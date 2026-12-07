import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Search, Eye, Pencil, BadgeCheck, LogIn, Trash2, MessageSquareText } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { StatusBadge } from "@/components/site/StatusBadge";
import { MemberDialog } from "@/components/admin/MemberDialog";
import { MemberEditDialog } from "@/components/admin/MemberEditDialog";
import { API, apiError, fmtDate, isTabletLocalMode, peso } from "@/lib/api";
import { cacheMembers, getCachedMembers, saveOfflineCheckin, saveOfflinePayment } from "@/lib/offlineStore";

const opts = { withCredentials: true };
const dayNumber = (date) => Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / 86400000;
const isExpiringSoon = (endDate) => {
  if (!endDate) return false;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const [year, month, day] = String(endDate).slice(0, 10).split("-").map(Number);
  const [todayYear, todayMonth, todayDay] = today.split("-").map(Number);
  if (![year, month, day, todayYear, todayMonth, todayDay].every(Number.isFinite)) return false;
  const daysLeft = dayNumber(new Date(Date.UTC(year, month - 1, day))) - dayNumber(new Date(Date.UTC(todayYear, todayMonth - 1, todayDay))) + 1;
  return daysLeft >= 1 && daysLeft <= 7;
};

const IconBtn = ({ icon: Icon, label, onClick, testid, disabled = false }) => (
  <button type="button" onClick={onClick} title={label} aria-label={label} disabled={disabled} className="grid h-8 w-8 place-items-center border border-border touch:h-11 touch:w-11 transition-colors hover:border-primary hover:text-primary disabled:cursor-wait disabled:opacity-50" data-testid={testid}>
    <Icon className="h-4 w-4" />
  </button>
);

export const MembersTable = ({ onChange, initialStatus = "all" }) => {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState(initialStatus);
  const [rows, setRows] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [offlineNotice, setOfflineNotice] = useState("");
  const [viewId, setViewId] = useState(null);
  const [editId, setEditId] = useState(null);
  const [delRow, setDelRow] = useState(null);
  const [processingPayments, setProcessingPayments] = useState({});

  const load = useCallback(async () => {
    try {
      const { data } = await axios.get(`${API}/admin/members`, { ...opts, params: { q, status } });
      setRows(data);
      await cacheMembers(data);
      setLoadError("");
      setOfflineNotice("");
    } catch (error) {
      if (isTabletLocalMode()) {
        setRows([]);
        setLoadError(apiError(error));
        setOfflineNotice("");
        return;
      }
      try {
        const cached = await getCachedMembers();
        const filtered = cached.filter((member) => {
          const term = q.trim().toLowerCase();
          const matchesText = !term || [member.name, member.mobile, member.ref_code].some((value) => String(value || "").toLowerCase().includes(term));
          const matchesStatus = status === "all" || member.status === status || (status === "expiring" && member.status === "active" && member.end_date && (new Date(member.end_date) - new Date()) / 86400000 <= 7);
          return matchesText && matchesStatus;
        }).sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
        setRows(filtered);
        setLoadError(filtered.length ? "" : cached.length ? "" : apiError(error));
        setOfflineNotice("Offline view: showing the last member list saved on this tablet.");
      } catch { setRows([]); setLoadError(apiError(error)); }
    }
  }, [q, status]);

  useEffect(() => {
    const t = setTimeout(() => { void load(); }, 250);
    return () => clearTimeout(t);
  }, [load]);

  const act = async (fn, msg) => {
    if (!navigator.onLine && !isTabletLocalMode()) {
      toast.error("This action needs a connection. Check-ins and new registrations can be saved offline.");
      return;
    }
    try {
      await fn();
      toast.success(msg);
      load();
      onChange?.();
    } catch (e) {
      toast.error(apiError(e));
    }
  };

  const checkIn = async (member) => {
    if (!navigator.onLine && !isTabletLocalMode()) {
      if (member.status !== "active") { toast.error("Only active memberships can be checked in."); return; }
      try {
        const checkin = await saveOfflineCheckin(member);
        if (checkin.already_checked_in) toast.info(`${member.name} was already checked in today; no duplicate was recorded.`);
        else {
          toast.success(`Check-in saved offline for ${member.name}`);
          setOfflineNotice("Check-in saved on this tablet and waiting to sync.");
          onChange?.();
        }
      } catch (error) { toast.error(error.message || "Could not save check-in offline."); }
      return;
    }
    try {
      const { data } = await axios.post(`${API}/admin/members/${member.id}/checkin`, {}, opts);
      if (data.already_checked_in) toast.info(`${member.name} was already checked in today; no duplicate was recorded.`);
      else toast.success(`${member.name} checked in`);
      void load();
      onChange?.();
    } catch (error) {
      if (error?.response) { toast.error(apiError(error)); return; }
      try {
        await saveOfflineCheckin(member);
        toast.success(`Check-in saved offline for ${member.name}`);
        setOfflineNotice("Connection to the server was lost. Check-in is saved on this tablet and waiting to sync.");
        onChange?.();
      } catch (storageError) { toast.error(storageError.message || apiError(error)); }
    }
  };

  const markPaid = async (member) => {
    if (processingPayments[member.id]) return;
    setProcessingPayments((current) => ({ ...current, [member.id]: true }));
    try {
      if (!navigator.onLine && !isTabletLocalMode()) {
        try {
          const updated = await saveOfflinePayment(member);
          setRows((current) => current.map((row) => row.id === member.id ? updated : row));
          toast.success(`Payment saved offline for ${member.name}; it will sync when connected.`);
          setOfflineNotice("Payment activation is saved on this tablet and waiting to sync.");
          onChange?.();
        } catch (error) { toast.error(error.message || "Could not save payment offline."); }
        return;
      }
      try {
        await axios.post(`${API}/admin/members/${member.id}/mark-paid`, {}, opts);
        toast.success(`${member.name} is now active`);
        void load();
        onChange?.();
      } catch (error) {
        if (error?.response) { toast.error(apiError(error)); return; }
        try {
          const updated = await saveOfflinePayment(member);
          setRows((current) => current.map((row) => row.id === member.id ? updated : row));
          toast.success(`Payment saved offline for ${member.name}; it will sync when connected.`);
          setOfflineNotice("Connection to the server was lost. Payment activation is saved on this tablet and waiting to sync.");
          onChange?.();
        } catch (storageError) { toast.error(storageError.message || apiError(error)); }
      }
    } finally {
      setProcessingPayments((current) => {
        const next = { ...current };
        delete next[member.id];
        return next;
      });
    }
  };

  return (
    <div className="border border-border bg-card" data-testid="members-table-card">
      <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, mobile or reference" className="h-10 rounded-none pl-9" data-testid="members-search-input" />
        </div>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="h-10 w-full rounded-none sm:w-52" data-testid="members-status-filter"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All members</SelectItem>
            <SelectItem value="pending">Pending payment</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="expiring">Expiring in 7 days</SelectItem>
            <SelectItem value="expired">Expired</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {offlineNotice && <p className="border-b border-border px-4 py-2 text-xs text-warn" role="status">{offlineNotice}</p>}
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Member</TableHead><TableHead className="hidden md:table-cell">Plan</TableHead><TableHead className="hidden sm:table-cell">Amount</TableHead><TableHead>Status</TableHead><TableHead className="hidden lg:table-cell">Valid until</TableHead><TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loadError ? (
              <TableRow><TableCell colSpan={6} className="py-8 text-center text-sm" role="alert">
                <p className="text-muted-foreground">{loadError}</p>
                <button type="button" onClick={() => { void load(); }} className="mt-3 border border-border px-3 py-2 font-bold uppercase tracking-wider hover:border-primary hover:text-primary">Retry</button>
              </TableCell></TableRow>
            ) : rows.length === 0 && <TableRow><TableCell colSpan={6} className="py-10 text-center text-muted-foreground" data-testid="members-empty">No members match.</TableCell></TableRow>}
            {rows.map((m) => (
              <TableRow key={m.id} data-testid={`member-row-${m.ref_code}`}>
                <TableCell>
                  <p className="font-semibold">{m.name} {m.sample && <span className="ml-1 text-[10px] uppercase tracking-wider text-muted-foreground">sample</span>}</p>
                  <p className="font-mono text-xs text-muted-foreground">{m.ref_code} · {m.mobile}</p>
                  <p className="mt-1 text-xs md:hidden">{m.plan_name}{m.treadmill ? " + Treadmill" : ""}{m.coaching ? " + Coaching" : ""} <span className="font-semibold sm:hidden">· {peso(m.total)}</span></p>
                  <p className="text-xs text-muted-foreground lg:hidden">Valid until {fmtDate(m.end_date)}</p>
                </TableCell>
                <TableCell className="hidden text-sm md:table-cell">{m.plan_name}{m.treadmill ? " + Treadmill" : ""}{m.coaching ? " + Coaching" : ""}</TableCell>
                <TableCell className="hidden font-semibold sm:table-cell">{peso(m.total)}</TableCell>
                <TableCell><StatusBadge status={m.status} expiringSoon={m.status === "active" && isExpiringSoon(m.end_date)} /></TableCell>
                <TableCell className="hidden text-sm lg:table-cell">{fmtDate(m.end_date)}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap justify-end gap-2">
                    <IconBtn icon={Eye} label="View waiver" onClick={() => setViewId(m.id)} testid={`view-${m.ref_code}`} />
                    <IconBtn icon={Pencil} label="Edit member details" onClick={() => setEditId(m.id)} testid={`edit-${m.ref_code}`} />
                    {m.sms_consent && !isTabletLocalMode() && <IconBtn icon={MessageSquareText} label={`Resend SMS to ${m.mobile}`} onClick={() => act(() => axios.post(`${API}/admin/members/${m.id}/resend-sms`, {}, opts), `SMS update sent to ${m.mobile}`)} testid={`resend-sms-${m.ref_code}`} />}
                    {m.status !== "active" && <IconBtn icon={BadgeCheck} label={m.status === "pending" ? "Mark paid" : "Renew (mark paid)"} onClick={() => markPaid(m)} disabled={!!processingPayments[m.id]} testid={`mark-paid-${m.ref_code}`} />}
                    {m.status === "active" && <IconBtn icon={LogIn} label="Check in" onClick={() => checkIn(m)} testid={`checkin-${m.ref_code}`} />}
                    <IconBtn icon={Trash2} label="Delete" onClick={() => setDelRow(m)} testid={`delete-${m.ref_code}`} />
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <MemberDialog memberId={viewId} onClose={() => setViewId(null)} />
      <MemberEditDialog memberId={editId} onClose={() => setEditId(null)} onSaved={() => { void load(); onChange?.(); }} />
      <AlertDialog open={!!delRow} onOpenChange={(o) => !o && setDelRow(null)}>
        <AlertDialogContent className="rounded-none" data-testid="delete-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {delRow?.name}?</AlertDialogTitle>
            <AlertDialogDescription>This removes the registration and signed waiver. This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-none" data-testid="delete-cancel">Cancel</AlertDialogCancel>
            <AlertDialogAction className="rounded-none" data-testid="delete-confirm" onClick={() => act(() => axios.delete(`${API}/admin/members/${delRow.id}`, opts), "Member deleted")}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
