import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { RefreshCw, Wifi, WifiOff } from "lucide-react";
import { API, isNativeApp, isTabletLocalMode } from "@/lib/api";
import { cacheCheckins, cacheMembers, cachePlans, pendingEventCount } from "@/lib/offlineStore";
import { syncOfflineEvents } from "@/lib/offlineSync";
import { getTabletNotificationSettings } from "@/lib/tabletNotifications";

export function OfflineStatus() {
  const [online, setOnline] = useState(() => navigator.onLine);
  const [pending, setPending] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const syncing = useRef(false);

  const refreshCount = useCallback(async () => {
    try { setPending(await pendingEventCount()); } catch { /* IndexedDB not available in this browser. */ }
  }, []);

  const sync = useCallback(async () => {
    if (!navigator.onLine || syncing.current) return;
    syncing.current = true;
    setBusy(true);
    setMessage("");
    try {
      const result = await syncOfflineEvents();
      setMessage(result.errors.length ? `${result.synced} synced · ${result.errors.length} need attention` : result.synced ? `${result.synced} saved item${result.synced === 1 ? "" : "s"} synced` : "");
    } catch (error) {
      setMessage(error?.response?.status === 401 ? "Reconnect and sign in again to sync saved work." : "Could not reach the server; work stays saved on this tablet.");
    } finally {
      await refreshCount();
      syncing.current = false;
      setBusy(false);
    }
  }, [refreshCount]);

  useEffect(() => {
    if (isTabletLocalMode()) {
      let active = true;
      const retryTabletNotifications = async () => {
        try {
          const settings = await getTabletNotificationSettings();
          if (active && navigator.onLine && (settings.gmailConfigured || settings.textbeeConfigured)) {
            await axios.post(`${API}/admin/notifications/retry`, {}, { withCredentials: true });
          }
        } catch { /* Failed confirmations stay in SQLite for a manual retry. */ }
      };
      const onTabletOnline = () => { void retryTabletNotifications(); };
      window.addEventListener("online", onTabletOnline);
      if (navigator.onLine) void retryTabletNotifications();
      return () => { active = false; window.removeEventListener("online", onTabletOnline); };
    }
    const onOnline = () => { setOnline(true); void sync(); };
    const onOffline = () => setOnline(false);
    const onQueueChanged = () => { void refreshCount(); };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("vfit-offline-queue-changed", onQueueChanged);
    void refreshCount();
    if (navigator.onLine) {
      // Keep a local member list for QR lookups when the tablet later loses network.
      axios.get(`${API}/admin/members`, { withCredentials: true })
        .then(({ data }) => cacheMembers(data))
        .catch(() => {});
      axios.get(`${API}/admin/checkins`, { withCredentials: true })
        .then(({ data }) => cacheCheckins(data))
        .catch(() => {});
      axios.get(`${API}/plans`, { withCredentials: true })
        .then(({ data }) => cachePlans(data))
        .catch(() => {});
      void sync();
    }
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("vfit-offline-queue-changed", onQueueChanged);
    };
  }, [refreshCount, sync]);

  if (isTabletLocalMode()) {
    return (
      <section className="mb-5 border border-primary/50 bg-card p-3 text-sm" data-testid="offline-status">
        <p className="font-semibold">Tablet-only storage · SQLite</p>
          <p className="mt-1 text-xs text-muted-foreground">Members, payments, and check-ins stay on this tablet. Email and TextBee SMS send when the tablet has internet access and their credentials are configured in Notifications.</p>
      </section>
    );
  }

  if (!isNativeApp() && online && pending === 0 && !message) return null;
  return (
    <section className={`mb-5 flex flex-col gap-3 border p-3 text-sm sm:flex-row sm:items-center sm:justify-between ${online ? "border-border bg-card" : "border-warn bg-card"}`} data-testid="offline-status">
      <div className="flex items-start gap-3">
        {online ? <Wifi className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-warn" />}
        <div>
          <p className="font-semibold">{online ? "Connected" : "Offline mode"}{pending ? ` · ${pending} item${pending === 1 ? "" : "s"} waiting to sync` : ""}</p>
          <p className="text-xs text-muted-foreground">{message || (online ? "Saved records sync with the gym database." : "Cached members remain available. New registrations and check-ins are saved on this tablet; email and SMS wait for reconnection.")}</p>
        </div>
      </div>
      {online && pending > 0 && <button type="button" onClick={() => void sync()} disabled={busy} className="inline-flex h-10 items-center justify-center gap-2 border border-border px-4 text-xs font-bold uppercase tracking-wider disabled:opacity-60" data-testid="offline-sync-button"><RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} /> Sync now</button>}
    </section>
  );
}
