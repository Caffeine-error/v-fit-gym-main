import { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { API, apiError } from "@/lib/api";
import { getTabletNotificationSettings, saveTabletNotificationSettings } from "@/lib/tabletNotifications";

export function TabletNotificationSettings() {
  const [status, setStatus] = useState(null);
  const [gmailAddress, setGmailAddress] = useState("vfitgymdanao@gmail.com");
  const [gmailAppPassword, setGmailAppPassword] = useState("");
  const [textbeeApiKey, setTextbeeApiKey] = useState("");
  const [clearGmail, setClearGmail] = useState(false);
  const [clearTextbee, setClearTextbee] = useState(false);
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    try { setStatus(await getTabletNotificationSettings()); }
    catch (error) { setStatus({ error: apiError(error) }); }
  };
  useEffect(() => { void refresh(); }, []);

  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const next = await saveTabletNotificationSettings({ gmailAddress, gmailAppPassword, textbeeApiKey, clearGmail, clearTextbee });
      setStatus(next);
      setGmailAppPassword("");
      setTextbeeApiKey("");
      setClearGmail(false);
      setClearTextbee(false);
      toast.success("Notification settings saved securely on this tablet.");
    } catch (error) { toast.error(apiError(error)); }
    finally { setBusy(false); }
  };

  const retry = async () => {
    setBusy(true);
    try {
      const { data } = await axios.post(`${API}/admin/notifications/retry`, {}, { withCredentials: true });
      toast.success(data.message || "Pending confirmations checked.");
      await refresh();
    } catch (error) { toast.error(apiError(error)); }
    finally { setBusy(false); }
  };

  return (
    <section className="max-w-3xl border border-border bg-card p-5 sm:p-7" data-testid="tablet-notification-settings">
      <p className="eyebrow">Tablet notification setup</p>
      <h2 className="mt-2 font-display text-4xl uppercase">Email & SMS</h2>
      <p className="mt-2 text-sm text-muted-foreground">The tablet sends Gmail through SMTP and SMS through TextBee over the internet. Credentials are encrypted with the Android Keystore and aren’t saved in the project or APK. TextBee still needs its paired gateway online and an SMS-capable SIM. The tablet also checks daily for active memberships expiring within 3 days and sends one reminder; it sends one more notice on or after the expiry date. Android may defer background work to save battery, and delivery waits until the tablet has internet.</p>
      <div className="mt-5 grid gap-2 border border-border p-4 text-sm sm:grid-cols-2">
        <p>Gmail: <strong>{status?.gmailConfigured ? `Configured (${status.gmailAddress})` : "Not configured"}</strong></p>
        <p>TextBee: <strong>{status?.textbeeConfigured ? "Configured" : "Not configured"}</strong></p>
        {status?.error && <p className="text-destructive sm:col-span-2">{status.error}</p>}
      </div>
      <form onSubmit={save} className="mt-5 grid gap-4" data-testid="tablet-notification-form">
        <label className="grid gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">Gym Gmail account
          <input type="email" value={gmailAddress} onChange={(event) => setGmailAddress(event.target.value)} autoComplete="off" className="h-11 border border-border bg-background px-3 text-sm font-normal normal-case tracking-normal text-foreground" />
        </label>
        <label className="grid gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">Gmail app password
          <input type="password" value={gmailAppPassword} onChange={(event) => setGmailAppPassword(event.target.value)} autoComplete="new-password" placeholder={status?.gmailConfigured ? "Saved securely · leave blank to keep current" : "Enter the Gmail App Password"} className="h-11 border border-border bg-background px-3 text-sm font-normal normal-case tracking-normal text-foreground" />
        </label>
        <label className="grid gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">TextBee API key
          <input type="password" value={textbeeApiKey} onChange={(event) => setTextbeeApiKey(event.target.value)} autoComplete="new-password" placeholder={status?.textbeeConfigured ? "Saved securely · leave blank to keep current" : "Enter the TextBee API key"} className="h-11 border border-border bg-background px-3 text-sm font-normal normal-case tracking-normal text-foreground" />
        </label>
        <div className="grid gap-2 text-sm text-muted-foreground">
          <label className="flex items-center gap-2"><input type="checkbox" checked={clearGmail} onChange={(event) => setClearGmail(event.target.checked)} /> Remove saved Gmail credentials</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={clearTextbee} onChange={(event) => setClearTextbee(event.target.checked)} /> Remove saved TextBee key</label>
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={busy} className="bg-primary px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-primary-foreground disabled:opacity-60">{busy ? "Saving…" : "Save on tablet"}</button>
          <button type="button" onClick={retry} disabled={busy || (!status?.gmailConfigured && !status?.textbeeConfigured)} className="border border-border px-5 py-3 text-xs font-bold uppercase tracking-wider disabled:opacity-50">Retry unsent confirmations</button>
        </div>
      </form>
    </section>
  );
}
