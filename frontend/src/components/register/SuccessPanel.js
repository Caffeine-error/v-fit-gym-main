import { Link } from "react-router-dom";
import { CheckCircle2, QrCode, UserCheck, Printer } from "lucide-react";
import { API, peso } from "@/lib/api";
import { GYM } from "@/data/gym";

export const SuccessPanel = ({ member }) => (
  <div className="mx-auto max-w-2xl border border-primary bg-card p-5 xs:p-8 sm:p-12 print:border-black print:p-0" data-testid="registration-success">
    <CheckCircle2 className="h-12 w-12 text-primary" />
    <h1 className="mt-6 font-display text-5xl uppercase xs:text-6xl">You're registered, {member.name.split(" ")[0]}!</h1>
    <p className="mt-3 text-muted-foreground">Your signed Waiver and Release is saved. Show this reference at the front desk.</p>
    <div className="mt-8 grid gap-px bg-border sm:grid-cols-3">
      <div className="bg-background p-5"><p className="text-xs uppercase tracking-widest text-muted-foreground">Reference</p><p className="font-mono text-xl font-bold text-primary" data-testid="success-ref-code">{member.ref_code}</p></div>
      <div className="bg-background p-5"><p className="text-xs uppercase tracking-widest text-muted-foreground">Plan</p><p className="font-semibold">{member.plan_name}</p></div>
      <div className="bg-background p-5"><p className="text-xs uppercase tracking-widest text-muted-foreground">To pay</p><p className="font-display text-4xl" data-testid="success-total">{peso(member.total)}</p></div>
    </div>
    <div className="mt-8 grid items-center gap-6 border border-border bg-background p-5 sm:grid-cols-[auto_1fr]" data-testid="success-qr-block">
      <img src={`${API}/qr/${member.qr_token}.png`} alt="Your check-in QR code" className="mx-auto h-56 w-56 bg-white p-2 sm:h-64 sm:w-64" data-testid="success-qr-image" />
      <div>
        <p className="font-display text-3xl uppercase">Your check-in QR</p>
        <p className="mt-2 text-sm text-muted-foreground">{member.email_status === "registration email disabled"
          ? "Confirmation emails are temporarily turned off. Show this QR code at the front desk every visit, or print this page to keep a copy."
          : <>Show this at the front desk every visit. We also sent it with your plan details to <span className="break-all font-semibold text-foreground" data-testid="success-email">{member.email}</span>. Check your Spam or Promotions folder if you don't see it.</>}
        </p>
      </div>
    </div>
    <div className="mt-8 flex items-start gap-4 border-t border-border pt-6">
      <QrCode className="h-8 w-8 shrink-0 text-primary" />
      <p className="text-sm text-muted-foreground"><span className="font-semibold text-foreground">Payment First Policy: No Payment, No Gym.</span> Pay at the desk in cash or via Metrobank / InstaPay QR ({GYM.payee}). Your membership starts the day staff confirm payment.</p>
    </div>
    <div className="mt-8 flex flex-col gap-3 xs:flex-row xs:flex-wrap xs:gap-4 print:hidden">
      <button type="button" onClick={() => window.print()} className="inline-flex items-center justify-center gap-2 border border-border px-6 py-3 text-sm font-bold uppercase tracking-wider hover:border-primary" data-testid="success-print-button"><Printer className="h-4 w-4" /> Print receipt</button>
      <Link to="/member" className="inline-flex items-center justify-center gap-2 bg-primary px-6 py-3 text-sm font-bold uppercase tracking-wider text-primary-foreground" data-testid="success-member-link"><UserCheck className="h-4 w-4" /> Check my status</Link>
      <Link to="/" className="inline-flex items-center justify-center border border-border px-6 py-3 text-sm font-bold uppercase tracking-wider hover:border-primary" data-testid="success-home-link">Back to home</Link>
    </div>
  </div>
);
