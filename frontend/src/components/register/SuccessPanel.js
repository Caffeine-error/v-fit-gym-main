import { Link } from "react-router-dom";
import { CheckCircle2, QrCode, Printer } from "lucide-react";
import { peso } from "@/lib/api";
import { GYM } from "@/data/gym";
import { MemberQrCode } from "@/components/site/MemberQrCode";

export const SuccessPanel = ({ member }) => (
  <div className="mx-auto max-w-2xl border border-primary bg-card p-5 xs:p-8 sm:p-12 print:border-black print:p-0" data-testid="registration-success">
    <CheckCircle2 className="h-12 w-12 text-primary" />
    <h1 className="mt-6 font-display text-5xl uppercase xs:text-6xl">{member.legacy_import ? "Old member recorded" : "Registration saved"}</h1>
    <p className="mt-3 text-muted-foreground">{member.name}'s signed Waiver and Release is {member.offline_state === "queued" ? "saved on this tablet and waiting to sync." : member.legacy_import ? `saved as a paid historical record for ${member.registration_date}. Keep this QR code and reference for check-in.` : "saved. Keep this QR code and reference for check-in."}</p>
    <div className="mt-8 grid gap-px bg-border sm:grid-cols-3">
      <div className="bg-background p-5"><p className="text-xs uppercase tracking-widest text-muted-foreground">Reference</p><p className="font-mono text-xl font-bold text-primary" data-testid="success-ref-code">{member.ref_code}</p></div>
      <div className="bg-background p-5"><p className="text-xs uppercase tracking-widest text-muted-foreground">Plan</p><p className="font-semibold">{member.plan_name}</p></div>
      <div className="bg-background p-5"><p className="text-xs uppercase tracking-widest text-muted-foreground">{member.legacy_import ? "Recorded amount" : "To pay"}</p><p className="font-display text-4xl" data-testid="success-total">{peso(member.total)}</p></div>
    </div>
    {member.offline_state === "queued" ? (
      <div className="mt-8 border border-warn bg-background p-5 text-sm" data-testid="success-qr-block">
        <p className="font-semibold">Saved offline · awaiting sync</p>
        <p className="mt-1 text-muted-foreground">The member reference is available now. A server QR code and confirmation messages become available after the tablet reconnects and the queued record syncs.</p>
      </div>
    ) : <div className="mt-8 grid items-center gap-6 border border-border bg-background p-5 sm:grid-cols-[auto_1fr]" data-testid="success-qr-block">
      <MemberQrCode token={member.qr_token} className="mx-auto h-56 w-56 bg-white p-2 sm:h-64 sm:w-64" />
      <div>
        <p className="font-display text-3xl uppercase">Your check-in QR</p>
        <p className="mt-2 text-sm text-muted-foreground">Show this at the front desk each visit, or print this page to keep a copy.</p>
        <div className="mt-3 space-y-1 text-sm text-muted-foreground" aria-live="polite">
          <p data-testid="success-email-status">
            {member.legacy_import && !member.tablet_local ? "Email: no notice sent for this imported historical member." : member.tablet_local ? <>Email: {member.email_status === "sent" ? "confirmation sent." : member.email_status === "not configured" ? "not sent; configure the gym Gmail account in Management → Notifications." : member.email_status?.includes("failed") ? "could not be sent; check internet and Gmail settings, then retry from Notifications." : "check delivery status in Management → Notifications."}</> : <>Email: {member.email_status === "registration email disabled"
              ? "confirmation delivery is disabled until SMTP is configured."
              : member.email_status === "not configured"
                ? "SMTP credentials are missing; add the Gmail App Password in backend/.env."
              : member.email_status?.includes("failed")
                ? "confirmation could not be sent; check the SMTP settings and resend from Members."
                : member.email_status?.includes("sent")
                  ? "confirmation sent."
                  : "confirmation is queued. If it does not arrive, check SMTP settings and resend from Members."}</>}
          </p>
          <p data-testid="success-sms-status">
            {member.legacy_import ? "SMS: no notice sent for this imported historical member." : member.tablet_local ? <>SMS: {!member.sms_consent ? "not sent because the member did not opt in." : member.sms_status === "accepted" ? "accepted by TextBee for sending." : member.sms_status === "not configured" ? "not sent; configure TextBee in Management → Notifications." : member.sms_status?.includes("failed") ? "could not be sent; check internet, TextBee gateway and SIM, then retry from Notifications." : "check delivery status in Management → Notifications."}</> : <>SMS: {member.sms_status === "queued"
              ? "confirmation text is queued."
              : member.sms_status === "not configured"
                ? "provider is not configured; share the reference and QR code with the member."
                : member.sms_status === "not requested"
                  ? "not sent because the member did not opt in."
                  : member.sms_status?.includes("failed")
                    ? "confirmation could not be sent; check the SMS provider and resend from Members."
                    : member.sms_status?.includes("accepted")
                      ? "confirmation accepted by the provider."
                      : "check the SMS delivery status in Members."}</>}
          </p>
        </div>
      </div>
    </div>}
    <div className="mt-8 flex items-start gap-4 border-t border-border pt-6">
      <QrCode className="h-8 w-8 shrink-0 text-primary" />
      <p className="text-sm text-muted-foreground">{member.legacy_import ? <><span className="font-semibold text-foreground">Historical payment imported.</span> This amount is included in revenue on {member.registration_date}. The membership validity runs from {member.start_date} to {member.end_date}.</> : <><span className="font-semibold text-foreground">Payment First Policy: No Payment, No Gym.</span> Pay at the desk in cash or via Metrobank / InstaPay QR ({GYM.payee}). Your membership starts the day staff confirm payment.</>}</p>
    </div>
    <div className="mt-8 flex flex-col gap-3 xs:flex-row xs:flex-wrap xs:gap-4 print:hidden">
      <button type="button" onClick={() => window.print()} className="inline-flex items-center justify-center gap-2 border border-border px-6 py-3 text-sm font-bold uppercase tracking-wider hover:border-primary" data-testid="success-print-button"><Printer className="h-4 w-4" /> Print receipt</button>
      <Link to="/admin/register" className="inline-flex items-center justify-center bg-primary px-6 py-3 text-sm font-bold uppercase tracking-wider text-primary-foreground" data-testid="success-register-another">Register another member</Link>
      <Link to="/admin" className="inline-flex items-center justify-center border border-border px-6 py-3 text-sm font-bold uppercase tracking-wider hover:border-primary" data-testid="success-management-link">Return to management</Link>
    </div>
  </div>
);
