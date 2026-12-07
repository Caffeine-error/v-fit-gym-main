import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { Capacitor } from "@capacitor/core";
import { BarcodeFormat, BarcodeScanner, LensFacing } from "@capacitor-mlkit/barcode-scanning";
import { Html5Qrcode } from "html5-qrcode";
import { Camera, CameraOff, CheckCircle2, AlertTriangle, XCircle, Keyboard, Volume2, VolumeX } from "lucide-react";
import { Input } from "@/components/ui/input";
import { API, apiError, fmtDate, fmtDateTime, isTabletLocalMode } from "@/lib/api";
import { playScanSound, unlockAudio } from "@/lib/scanSounds";
import { getCachedCheckins, getCachedMemberByCode, saveOfflineCheckin } from "@/lib/offlineStore";

const soundKind = (r) => (r.status !== "active" ? "error" : r.expiring_soon ? "warning" : "success");

const READER_ID = "vfit-qr-reader";

async function centerCropQrPhoto(file, fraction) {
  const bitmap = await createImageBitmap(file);
  const cropSide = Math.floor(Math.min(bitmap.width, bitmap.height) * fraction);
  const sourceX = Math.floor((bitmap.width - cropSide) / 2);
  const sourceY = Math.floor((bitmap.height - cropSide) / 2);
  const outputSide = Math.min(2048, Math.max(1024, cropSide));
  const canvas = document.createElement("canvas");
  canvas.width = outputSide;
  canvas.height = outputSide;
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close?.();
    throw new Error("Could not process photo");
  }
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, sourceX, sourceY, cropSide, cropSide, 0, 0, outputSide, outputSide);
  bitmap.close?.();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Could not prepare photo");
  return new File([blob], "member-qr-crop.png", { type: "image/png" });
}

function verdict(r) {
  if (r.status === "active" && r.expiring_soon)
    return { tone: "bg-warn text-black", Icon: AlertTriangle, title: `Expiring in ${r.days_left} day${r.days_left === 1 ? "" : "s"}`, note: "Remind them to renew." };
  if (r.status === "active") return { tone: "bg-success text-white", Icon: CheckCircle2, title: "Active", note: `${r.days_left} days left` };
  if (r.status === "pending") return { tone: "bg-primary text-primary-foreground", Icon: XCircle, title: "Not paid", note: "Payment first: no payment, no gym." };
  return { tone: "bg-primary text-primary-foreground", Icon: XCircle, title: "Expired", note: "Renew at the desk before entry." };
}

const ScanResult = ({ r }) => {
  const v = verdict(r);
  const m = r.member;
  return (
    <div className="border border-border bg-card" data-testid="scan-result">
      <div className={`flex items-center gap-4 p-5 ${v.tone}`}>
        <v.Icon className="h-10 w-10 shrink-0" />
        <div>
          <p className="font-display text-5xl uppercase leading-none" data-testid="scan-result-status">{v.title}</p>
          <p className="text-sm font-semibold opacity-90">{v.note}</p>
        </div>
      </div>
      <div className="grid gap-1 p-5 text-sm">
        <p className="font-display text-4xl uppercase" data-testid="scan-result-name">{m.name}</p>
        <p className="font-mono text-xs text-muted-foreground">{m.ref_code} · {m.mobile}</p>
        <p className="mt-2">{m.plan_name}{m.treadmill ? " + Treadmill" : ""}{m.coaching ? " + 30 Days Coaching" : ""}</p>
        <p className="text-muted-foreground">Valid until: {fmtDate(m.end_date)}</p>
        <p className="mt-3 font-semibold" data-testid="scan-result-checkin">
          {r.checked_in && `Checked in at ${fmtDateTime(r.checked_in_at)}`}
          {r.already_checked_in && `Already checked in at ${fmtDateTime(r.checked_in_at)}`}
          {!r.checked_in && !r.already_checked_in && "Not checked in"}
        </p>
        {r.checked_in && r.sms_status && <p className="text-xs text-muted-foreground" data-testid="scan-checkin-sms-status">
          SMS: {r.sms_status === "accepted" ? "TextBee accepted the check-in notice." : r.sms_status === "not requested" ? "Not sent; SMS consent was not recorded." : r.sms_status === "not configured" ? "Not sent; configure TextBee in Management → Notifications." : r.sms_status.startsWith("failed") ? "Could not be sent; check internet and TextBee setup." : "Check-in saved; SMS status is unavailable."}
        </p>}
        {r.offline && <p className="mt-2 text-xs font-semibold text-warn">Saved on this tablet · waiting to sync</p>}
      </div>
    </div>
  );
};

export const ScanPanel = ({ onChange }) => {
  const scanner = useRef(null);
  const nativeListener = useRef(null);
  const last = useRef({ code: "", at: 0 });
  const [running, setRunning] = useState(false);
  const [nativeScanning, setNativeScanning] = useState(false);
  const [camError, setCamError] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [manual, setManual] = useState("");
  const [sound, setSound] = useState(() => localStorage.getItem("vfit-scan-sound") !== "off");
  const soundRef = useRef(sound);

  const toggleSound = () => {
    unlockAudio();
    const next = !sound;
    setSound(next);
    soundRef.current = next;
    localStorage.setItem("vfit-scan-sound", next ? "on" : "off");
    if (next) playScanSound("success");
  };

  const lookup = useCallback(async (code) => {
    const now = Date.now();
    if (code === last.current.code && now - last.current.at < 4000) return;
    last.current = { code, at: now };
    setError("");
    const lookupOffline = async () => {
      const member = await getCachedMemberByCode(code);
      if (!member) throw new Error("This member is not in the tablet’s saved member list. Reconnect and sync the list before scanning them offline.");
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
      const status = member.status === "active" && member.end_date && member.end_date < today ? "expired" : member.status;
      const daysLeft = status === "active" && member.end_date ? Math.max(0, Math.ceil((new Date(`${member.end_date}T00:00:00+08:00`) - new Date()) / 86400000) + 1) : 0;
      const checkins = await getCachedCheckins();
      const recent = checkins.find((checkin) => checkin.member_id === member.id && new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(checkin.at)) === today);
      const result = { member, status, days_left: daysLeft, expiring_soon: status === "active" && daysLeft <= 7, checked_in: false, already_checked_in: false, offline: true };
      if (status === "active" && recent) { result.already_checked_in = true; result.checked_in_at = recent.at; }
      else if (status === "active") {
        const checkin = await saveOfflineCheckin(member);
        result.already_checked_in = Boolean(checkin.already_checked_in);
        result.checked_in = !result.already_checked_in;
        result.checked_in_at = checkin.at;
        if (result.checked_in) onChange?.();
      }
      setResult(result);
      if (soundRef.current) playScanSound(soundKind(result));
    };
    try {
      if (!navigator.onLine && Capacitor.isNativePlatform() && !isTabletLocalMode()) { await lookupOffline(); return; }
      const { data } = await axios.post(`${API}/admin/scan`, { code }, { withCredentials: true });
      setResult(data);
      if (soundRef.current) playScanSound(soundKind(data));
      if (data.checked_in) onChange?.();
    } catch (e) {
      if (Capacitor.isNativePlatform() && !e?.response) {
        try { await lookupOffline(); return; } catch (offlineError) { e = offlineError; }
      }
      setResult(null);
      setError(e?.response ? apiError(e) : e?.message || apiError(e));
      if (soundRef.current) playScanSound("error");
    }
  }, [onChange]);

  const stopNative = useCallback(async () => {
    try { await nativeListener.current?.remove(); } catch { /* Listener may already be removed by the plugin. */ }
    nativeListener.current = null;
    try { await BarcodeScanner.stopScan(); } catch { /* Scanner may already have stopped after a scan. */ }
    document.body.classList.remove("barcode-scanner-active");
    setNativeScanning(false);
    setRunning(false);
  }, []);

  const stop = useCallback(async () => {
    if (Capacitor.isNativePlatform()) {
      await stopNative();
      return;
    }
    if (scanner.current?.isScanning) await scanner.current.stop();
    setRunning(false);
  }, [stopNative]);

  const scanPhoto = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setCamError("");
    setError("");
    setResult(null);
    try {
      scanner.current = scanner.current || new Html5Qrcode(READER_ID);
      let code = "";
      const attempts = [file];
      for (const fraction of [0.8, 0.6, 0.4]) {
        try { attempts.push(await centerCropQrPhoto(file, fraction)); } catch { /* Keep trying the original and other crops. */ }
      }
      for (const image of attempts) {
        try {
          code = await scanner.current.scanFile(image, false);
          if (code) break;
        } catch { /* Try a tighter crop; the QR may be small in the full photo. */ }
      }
      if (!code) throw new Error("QR not found");
      last.current = { code: "", at: 0 };
      await lookup(code);
    } catch {
      setError("No readable member QR code was found in that photo. Try a clearer, closer photo, or enter the member reference code.");
    }
  };

  const start = async () => {
    setCamError("");
    unlockAudio();
    if (Capacitor.isNativePlatform()) {
      try {
        const { supported } = await BarcodeScanner.isSupported();
        if (!supported) throw new Error("This tablet does not support native barcode scanning.");
        const permission = await BarcodeScanner.requestPermissions();
        if (permission.camera !== "granted") throw new Error("Allow camera access for V-Fit Gym Management in Android settings, then try again.");

        document.body.classList.add("barcode-scanner-active");
        setNativeScanning(true);
        nativeListener.current = await BarcodeScanner.addListener("barcodesScanned", async ({ barcodes }) => {
          const code = barcodes.find((barcode) => barcode.format === BarcodeFormat.QrCode)?.rawValue || barcodes[0]?.rawValue;
          if (!code) return;
          await stopNative();
          await lookup(code);
        });
        await BarcodeScanner.startScan({ formats: [BarcodeFormat.QrCode], lensFacing: LensFacing.Back });
        setRunning(true);
      } catch (e) {
        await stopNative();
        setCamError(e?.message || "The tablet camera could not start. Check app camera permission and try again.");
      }
      return;
    }
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCamError("Live camera preview requires a secure HTTPS address on phones and tablets. This local HTTP address blocks live camera access even when permission is allowed. Use Scan QR Photo below, or enter the member reference code.");
      return;
    }
    try {
      scanner.current = scanner.current || new Html5Qrcode(READER_ID);
      await scanner.current.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 240, height: 240 } }, (text) => lookup(text), () => {});
      setRunning(true);
    } catch (e) {
      const message = e?.name === "NotAllowedError"
        ? "Camera permission was denied. Allow camera access for this site in your browser settings, then try again."
        : e?.name === "NotFoundError"
          ? "No camera was found on this device. Enter the member reference code below instead."
          : e?.name === "NotReadableError"
            ? "The camera is busy in another app. Close other camera apps and try again."
            : "The camera could not start. Try Chrome over HTTPS, or enter the member reference code below.";
      setCamError(message);
    }
  };

  useEffect(() => () => {
    if (scanner.current?.isScanning) scanner.current.stop();
    if (Capacitor.isNativePlatform()) {
      nativeListener.current?.remove();
      void BarcodeScanner.stopScan();
      document.body.classList.remove("barcode-scanner-active");
    }
  }, []);

  const submitManual = (e) => {
    e.preventDefault();
    if (manual.trim()) {
      unlockAudio();
      last.current = { code: "", at: 0 };
      lookup(manual.trim());
      setManual("");
    }
  };

  return (
    <div className="grid gap-6 md:grid-cols-2" data-testid="scan-panel">
      <div className="border border-border bg-card p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="eyebrow">Scan member QR</p>
          <div className="flex items-center gap-2">
            <button type="button" onClick={toggleSound} aria-label={sound ? "Mute scan sounds" : "Turn on scan sounds"} title={sound ? "Sound on" : "Sound off"} className={`grid h-11 w-11 place-items-center border transition-colors ${sound ? "border-primary text-primary" : "border-border text-muted-foreground"}`} data-testid="scan-sound-toggle">
              {sound ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
            </button>
            <label className="inline-flex h-11 cursor-pointer items-center gap-2 border border-border px-3 text-xs font-extrabold uppercase tracking-wider hover:border-primary sm:px-4" data-testid="scan-photo-button">
              <Camera className="h-4 w-4" /> <span>Scan QR Photo</span>
              <input type="file" accept="image/*" capture="environment" onChange={scanPhoto} className="sr-only" aria-label="Take or choose a photo of a member QR code" />
            </label>
            <button type="button" onClick={running ? stop : start} className={`inline-flex h-11 items-center gap-2 px-5 text-sm font-extrabold uppercase tracking-wider ${running ? "border border-border" : "bg-primary text-primary-foreground"}`} data-testid="scan-camera-toggle">
              {running ? <><CameraOff className="h-4 w-4" /> Stop camera</> : <><Camera className="h-4 w-4" /> {Capacitor.isNativePlatform() ? "Scan with camera" : "Start camera"}</>}
            </button>
          </div>
        </div>
        <div className="relative aspect-square w-full overflow-hidden bg-ink">
          <div id={READER_ID} className="h-full w-full [&_video]:h-full [&_video]:w-full [&_video]:object-cover" data-testid="scan-camera-view" />
          {!running && <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white/70">Tap “Start camera” and hold the member's QR code in front of the tablet.</p>}
        </div>
        {camError && <p className="mt-3 text-sm font-semibold text-warn" data-testid="scan-camera-error">{camError}</p>}
        <form onSubmit={submitManual} className="mt-4 flex gap-2" data-testid="scan-manual-form">
          <div className="relative flex-1">
            <Keyboard className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="Or type reference, e.g. VF-ABC123" className="h-11 rounded-none pl-9" data-testid="scan-manual-input" />
          </div>
          <button type="submit" className="h-11 border border-border px-4 text-sm font-bold uppercase tracking-wider hover:border-primary" data-testid="scan-manual-submit">Check</button>
        </form>
      </div>
      {nativeScanning && (
        <div className="barcode-scanner-modal" role="dialog" aria-modal="true" aria-label="Scan a member QR code" data-testid="native-qr-scanner">
          <div className="absolute inset-x-0 top-0 flex items-center justify-between bg-black/70 px-5 py-4 text-white">
            <span className="font-bold uppercase tracking-wider">Scan member QR</span>
            <button type="button" onClick={stop} className="border border-white/50 px-4 py-2 text-xs font-bold uppercase tracking-wider">Cancel</button>
          </div>
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <div className="h-64 w-64 border-2 border-primary shadow-[0_0_0_9999px_rgba(0,0,0,0.32)]" />
          </div>
          <p className="absolute inset-x-4 bottom-10 text-center text-sm font-semibold text-white drop-shadow">Hold the member’s QR code inside the frame</p>
        </div>
      )}
      <div className="grid content-start gap-4">
        {error && <div className="border border-primary bg-card p-5 text-sm font-semibold" data-testid="scan-error">{error}</div>}
        {result ? <ScanResult r={result} /> : !error && (
          <div className="grid min-h-[240px] place-items-center border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            The member's status shows here: active, expiring soon, expired or not paid. Active members are checked in automatically.
          </div>
        )}
      </div>
    </div>
  );
};
