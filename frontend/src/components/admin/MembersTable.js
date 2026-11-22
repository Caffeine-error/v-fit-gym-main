import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Search, Eye, BadgeCheck, LogIn, Trash2, MessageSquareText } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { StatusBadge } from "@/components/site/StatusBadge";
import { MemberDialog } from "@/components/admin/MemberDialog";
import { API, apiError, fmtDate, peso } from "@/lib/api";

const opts = { withCredentials: true };

const IconBtn = ({ icon: Icon, label, onClick, testid }) => (
  <button type="button" onClick={onClick} title={label} aria-label={label} className="grid h-8 w-8 place-items-center border border-border touch:h-11 touch:w-11 transition-colors hover:border-primary hover:text-primary" data-testid={testid}>
    <Icon className="h-4 w-4" />
  </button>
);

export const MembersTable = ({ onChange, initialStatus = "all" }) => {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState(initialStatus);
  const [rows, setRows] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [viewId, setViewId] = useState(null);
  const [delRow, setDelRow] = useState(null);

  const load = useCallback(async () => {
    try {
      const { data } = await axios.get(`${API}/admin/members`, { ...opts, params: { q, status } });
      setRows(data);
      setLoadError("");
    } catch (error) {
      setRows([]);
      setLoadError(apiError(error));
    }
  }, [q, status]);

  useEffect(() => {
    const t = setTimeout(() => { void load(); }, 250);
    return () => clearTimeout(t);
  }, [load]);

  const act = async (fn, msg) => {
    try {
      await fn();
      toast.success(msg);
      load();
      onChange?.();
    } catch (e) {
      toast.error(apiError(e));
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
                <TableCell><StatusBadge status={m.status} /></TableCell>
                <TableCell className="hidden text-sm lg:table-cell">{fmtDate(m.end_date)}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap justify-end gap-2">
                    <IconBtn icon={Eye} label="View waiver" onClick={() => setViewId(m.id)} testid={`view-${m.ref_code}`} />
                    {m.sms_consent && <IconBtn icon={MessageSquareText} label={`Resend SMS to ${m.mobile}`} onClick={() => act(() => axios.post(`${API}/admin/members/${m.id}/resend-sms`, {}, opts), `SMS update sent to ${m.mobile}`)} testid={`resend-sms-${m.ref_code}`} />}
                    {m.status !== "active" && <IconBtn icon={BadgeCheck} label={m.status === "pending" ? "Mark paid" : "Renew (mark paid)"} onClick={() => act(() => axios.post(`${API}/admin/members/${m.id}/mark-paid`, {}, opts), `${m.name} is now active`)} testid={`mark-paid-${m.ref_code}`} />}
                    {m.status === "active" && <IconBtn icon={LogIn} label="Check in" onClick={() => act(() => axios.post(`${API}/admin/members/${m.id}/checkin`, {}, opts), `${m.name} checked in`)} testid={`checkin-${m.ref_code}`} />}
                    <IconBtn icon={Trash2} label="Delete" onClick={() => setDelRow(m)} testid={`delete-${m.ref_code}`} />
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <MemberDialog memberId={viewId} onClose={() => setViewId(null)} />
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
