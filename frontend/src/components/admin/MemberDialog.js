import { useEffect, useState } from "react";
import axios from "axios";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/site/StatusBadge";
import { API, apiError, fmtDate, peso } from "@/lib/api";
import { WAIVER } from "@/data/gym";

const Row = ({ k, v }) => (
  <div className="grid grid-cols-1 gap-1 border-b xs:grid-cols-[140px_1fr] xs:gap-3 border-border py-2 text-sm"><span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{k}</span><span>{v}</span></div>
);

export const MemberDialog = ({ memberId, onClose }) => {
  const [m, setM] = useState(null);
  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    let current = true;
    setM(null);
    setLoadError("");
    if (memberId) {
      axios.get(`${API}/admin/members/${memberId}`, { withCredentials: true })
        .then((r) => { if (current) setM(r.data); })
        .catch((error) => { if (current) setLoadError(apiError(error)); });
    }
    return () => { current = false; };
  }, [memberId]);
  return (
    <Dialog open={!!memberId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-2xl overflow-y-auto rounded-none p-4 sm:p-6" data-testid="member-dialog">
        <DialogHeader>
          <DialogTitle className="font-display text-4xl uppercase">{WAIVER.title}</DialogTitle>
        </DialogHeader>
        {loadError ? <p className="text-sm text-destructive" role="alert">Member details could not be loaded: {loadError}</p> : !m ? <p className="text-sm text-muted-foreground">Loading…</p> : (
          <div>
            <div className="mb-4 flex items-center gap-3"><span className="font-mono text-sm">{m.ref_code}</span><StatusBadge status={m.status} /></div>
            <Row k="Name" v={m.name} />
            <Row k="Address" v={m.address} />
            <Row k="Mobile No." v={m.mobile} />
            <Row k="Email" v={m.email ? `${m.email}${m.email_status ? ` (${m.email_status})` : ""}` : "None (sample record)"} />
            <Row k="SMS consent" v={m.sms_consent ? "Opted in" : "Not opted in"} />
            <Row k="SMS status" v={m.sms_status || "Not sent"} />
            <Row k="Birthday" v={fmtDate(m.birthday)} />
            <div className="border-b border-border py-3">
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">Signature</p>
              {m.signature ? <img src={m.signature} alt="Member signature" className="h-28 border border-border bg-white" data-testid="member-signature-image" /> : <p className="text-sm text-muted-foreground">Signed on paper (sample record)</p>}
            </div>
            <p className="mt-5 mb-1 font-display text-2xl uppercase">In Case of Emergency</p>
            <Row k="Contact Person" v={m.emergency.contact_person} />
            <Row k="Mobile No." v={m.emergency.mobile} />
            <Row k="Address" v={m.emergency.address} />
            <p className="mt-5 mb-1 font-display text-2xl uppercase">Plan</p>
            <Row k="Plan" v={`${m.plan_name}${m.treadmill ? " + Treadmill" : ""}${m.coaching ? " + 30 Days Coaching" : ""}`} />
            <Row k="Amount" v={peso(m.total)} />
            <Row k="Valid" v={m.start_date ? `${fmtDate(m.start_date)} → ${fmtDate(m.end_date)}` : "Not yet paid"} />
            <Row k="Registered" v={fmtDate(m.created_at)} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
