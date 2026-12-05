import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Footprints, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { API, apiError, fmtDateTime, isTabletLocalMode, peso } from "@/lib/api";
import { cacheCheckins, getCachedCheckins, saveOfflineWalkin } from "@/lib/offlineStore";

const opts = { withCredentials: true };
const KINDS = [
  { id: "regular-session", label: "Regular Session", price: 99 },
];

export const CheckinsPanel = ({ onChange, refreshKey }) => {
  const [name, setName] = useState("");
  const [kind, setKind] = useState("regular-session");
  const [feed, setFeed] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [offlineNotice, setOfflineNotice] = useState("");
  const [deleteRow, setDeleteRow] = useState(null);

  const load = useCallback(async () => {
    try {
      const { data } = await axios.get(`${API}/admin/checkins`, opts);
      setFeed(data);
      await cacheCheckins(data);
      setLoadError("");
      setOfflineNotice("");
    } catch (error) {
      if (isTabletLocalMode()) {
        setFeed([]);
        setLoadError(apiError(error));
        setOfflineNotice("");
        return;
      }
      try {
        const cached = await getCachedCheckins();
        setFeed(cached.slice(0, 50));
        setLoadError(cached.length ? "" : apiError(error));
        setOfflineNotice("Offline view: showing check-ins saved on this tablet.");
      } catch { setFeed([]); setLoadError(apiError(error)); }
    }
  }, []);
  useEffect(() => { void load(); }, [load, refreshKey]);

  const submit = async (e) => {
    e.preventDefault();
    if (!navigator.onLine && !isTabletLocalMode()) {
      try {
        await saveOfflineWalkin(name, kind);
        toast.success(`Walk-in saved offline: ${name}`);
        setName("");
        setOfflineNotice("Walk-in and payment saved on this tablet; both will sync when connected.");
        void load();
        onChange?.();
      } catch (error) { toast.error(error.message || "Could not save walk-in offline."); }
      return;
    }
    try {
      await axios.post(`${API}/admin/walkins`, { name, kind }, opts);
      toast.success(`Walk-in recorded: ${name}`);
      setName("");
      void load();
      onChange?.();
    } catch (err) {
      if (!err?.response) {
        try {
          await saveOfflineWalkin(name, kind);
          toast.success(`Walk-in saved offline: ${name}`);
          setName("");
          setOfflineNotice("Connection to the server was lost. Walk-in and payment are saved on this tablet and waiting to sync.");
          void load();
          onChange?.();
          return;
        } catch (storageError) { toast.error(storageError.message || apiError(err)); return; }
      }
      toast.error(apiError(err));
    }
  };

  const removeCheckin = async (checkin) => {
    if (!checkin || checkin.offline_state === "queued" || String(checkin.id).startsWith("local:")) {
      toast.error("Queued offline check-ins can’t be deleted until they sync.");
      return;
    }
    if (!navigator.onLine && !isTabletLocalMode()) {
      toast.error("Connect to the gym server to delete a check-in record.");
      return;
    }
    try {
      await axios.delete(`${API}/admin/checkins/${checkin.id}`, opts);
      toast.success("Check-in history entry deleted");
      setDeleteRow(null);
      await load();
      onChange?.();
    } catch (error) {
      toast.error(apiError(error));
    }
  };

  return (
    <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-[0.8fr_1.2fr]">
      <form onSubmit={submit} className="border border-border bg-card p-4 sm:p-6" data-testid="walkin-form">
        <p className="eyebrow mb-4 flex items-center gap-2"><Footprints className="h-4 w-4" /> Record a walk-in</p>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Walk-in name" className="h-11 rounded-none" data-testid="walkin-name-input" />
        <div className="mt-4 grid grid-cols-1 gap-2 xs:grid-cols-2">
          {KINDS.map((k) => (
            <button type="button" key={k.id} onClick={() => setKind(k.id)} className={`border p-3 text-left transition-colors ${kind === k.id ? "border-primary bg-accent/60" : "border-border hover:border-primary/60"}`} data-testid={`walkin-kind-${k.id}`}>
              <span className="block text-xs font-bold uppercase tracking-wider">{k.label}</span>
              <span className="font-display text-3xl">{peso(k.price)}</span>
            </button>
          ))}
        </div>
        <button type="submit" disabled={name.trim().length < 2} className="mt-5 w-full bg-primary px-6 py-3 text-sm font-extrabold uppercase tracking-wider text-primary-foreground disabled:opacity-50" data-testid="walkin-submit-button">
          Collect payment & check in
        </button>
      </form>
      <div className="border border-border bg-card p-4 sm:p-6" data-testid="checkin-feed">
        <p className="eyebrow mb-4">Latest check-ins</p>
        {offlineNotice && <p className="mb-3 text-xs text-warn" role="status">{offlineNotice}</p>}
        <ul className="max-h-[420px] divide-y divide-border overflow-y-auto">
          {loadError ? (
            <li className="py-4 text-sm" role="alert">
              <p className="text-muted-foreground">{loadError}</p>
              <button type="button" onClick={() => { void load(); }} className="mt-3 border border-border px-3 py-2 font-bold uppercase tracking-wider hover:border-primary hover:text-primary">Retry</button>
            </li>
          ) : feed.length === 0 && <li className="py-4 text-sm text-muted-foreground">No check-ins yet.</li>}
          {feed.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 py-3 text-sm" data-testid={`checkin-row-${c.id}`}>
              <span><span className="font-semibold">{c.name}</span><span className="block text-xs text-muted-foreground">{c.kind === "member" ? "Member" : c.kind}</span></span>
              <span className="flex items-center gap-3">
                <span className="text-right text-xs text-muted-foreground">{fmtDateTime(c.at)}{c.amount ? <span className="block font-semibold text-foreground">{peso(c.amount)}</span> : null}</span>
                <button type="button" onClick={() => setDeleteRow(c)} title="Delete check-in history entry" aria-label={`Delete check-in history for ${c.name}`} className="grid h-9 w-9 shrink-0 place-items-center border border-border transition-colors hover:border-destructive hover:text-destructive disabled:opacity-40" disabled={c.offline_state === "queued" || String(c.id).startsWith("local:")} data-testid={`delete-checkin-${c.id}`}>
                  <Trash2 className="h-4 w-4" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <AlertDialog open={!!deleteRow} onOpenChange={(open) => !open && setDeleteRow(null)}>
        <AlertDialogContent className="rounded-none" data-testid="delete-checkin-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this check-in?</AlertDialogTitle>
            <AlertDialogDescription>This removes the history entry for {deleteRow?.name}. If it was a paid walk-in, its linked payment is removed from dashboard revenue too.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-none">Cancel</AlertDialogCancel>
            <AlertDialogAction className="rounded-none" onClick={(event) => { event.preventDefault(); void removeCheckin(deleteRow); }} data-testid="delete-checkin-confirm">Delete history</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
