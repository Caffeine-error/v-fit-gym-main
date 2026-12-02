import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Footprints } from "lucide-react";
import { Input } from "@/components/ui/input";
import { API, apiError, fmtDateTime, peso } from "@/lib/api";
import { cacheCheckins, getCachedCheckins, saveOfflineWalkin } from "@/lib/offlineStore";

const opts = { withCredentials: true };
const KINDS = [
  { id: "regular-session", label: "Regular Session", price: 99 },
  { id: "weight-training", label: "Weight Training (Coach)", price: 250 },
];

export const CheckinsPanel = ({ onChange, refreshKey }) => {
  const [name, setName] = useState("");
  const [kind, setKind] = useState("regular-session");
  const [feed, setFeed] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [offlineNotice, setOfflineNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await axios.get(`${API}/admin/checkins`, opts);
      setFeed(data);
      await cacheCheckins(data);
      setLoadError("");
      setOfflineNotice("");
    } catch (error) {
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
    if (!navigator.onLine) {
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
            <li key={c.id} className="flex items-center justify-between gap-4 py-3 text-sm">
              <span><span className="font-semibold">{c.name}</span><span className="block text-xs text-muted-foreground">{c.kind === "member" ? "Member" : c.kind}</span></span>
              <span className="text-right text-xs text-muted-foreground">{fmtDateTime(c.at)}{c.amount ? <span className="block font-semibold text-foreground">{peso(c.amount)}</span> : null}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};
