import { useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Loader2, Search, History } from "lucide-react";
import { Navbar } from "@/components/site/Navbar";
import { Footer } from "@/components/site/Footer";
import { Field } from "@/components/register/Field";
import { BirthdayPicker } from "@/components/register/BirthdayPicker";
import { StatusBadge } from "@/components/site/StatusBadge";
import { Progress } from "@/components/ui/progress";
import { API, apiError, fmtDate, fmtDateTime, peso } from "@/lib/api";

const daysBetween = (a, b) => Math.round((new Date(`${b}T00:00:00`) - new Date(`${a}T00:00:00`)) / 86400000);

const MembershipCard = ({ m }) => {
  const today = new Date().toISOString().slice(0, 10);
  const total = m.start_date ? daysBetween(m.start_date, m.end_date) + 1 : 0;
  const left = m.end_date ? Math.max(0, daysBetween(today, m.end_date) + 1) : 0;
  return (
    <div className="border border-border bg-card p-5 xs:p-6 sm:p-8" data-testid={`membership-card-${m.ref_code}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-mono text-sm text-muted-foreground">{m.ref_code}</p>
        <StatusBadge status={m.status} testid="membership-status" />
      </div>
      <h2 className="mt-4 font-display text-5xl uppercase">{m.plan_name}</h2>
      <p className="text-sm text-muted-foreground">
        {peso(m.total)}{m.treadmill ? " · with treadmill" : ""}{m.coaching ? " · with 30 Days Coaching" : ""}
      </p>
      {m.status === "pending" ? (
        <p className="mt-6 border-l-2 border-warn pl-4 text-sm">Payment first, no payment, no gym. Pay {peso(m.total)} at the front desk or via InstaPay to activate.</p>
      ) : (
        <div className="mt-6">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <span className="text-xs uppercase tracking-widest text-muted-foreground">{fmtDate(m.start_date)} → {fmtDate(m.end_date)}</span>
            <span className="font-display text-3xl text-primary xs:text-4xl" data-testid="membership-days-left">{left} days left</span>
          </div>
          <Progress value={total ? (left / total) * 100 : 0} className="mt-3 h-2 rounded-none" />
        </div>
      )}
      {m.qr_token && (
        <div className="mt-6 flex flex-col items-center gap-4 border-t border-border pt-6 xs:flex-row" data-testid="member-qr-block">
          <img src={`${API}/qr/${m.qr_token}.png`} alt="My check-in QR code" className="h-52 w-52 shrink-0 bg-white p-2" data-testid="member-qr-image" />
          <p className="text-sm text-muted-foreground"><span className="block font-display text-2xl uppercase text-foreground">My check-in QR</span>Show this to staff at the front desk. They scan it to check you in.</p>
        </div>
      )}
    </div>
  );
};

export default function MemberPortal() {
  const [mobile, setMobile] = useState("");
  const [birthday, setBirthday] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const lookup = async (e) => {
    e.preventDefault();
    if (!mobile || !birthday) return toast.error("Enter your mobile number and birthday");
    setBusy(true);
    try {
      const { data } = await axios.post(`${API}/members/lookup`, { mobile, birthday });
      setResult(data);
    } catch (err) {
      setResult(null);
      toast.error(apiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen" data-testid="member-page">
      <Navbar />
      <main className="safe-x mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] gap-10 py-10 sm:py-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:px-8 lg:py-16">
        <div>
          <p className="eyebrow mb-3">Member area</p>
          <h1 className="font-display text-5xl uppercase xs:text-6xl sm:text-7xl">Check my <span className="text-primary">membership</span></h1>
          <p className="mt-3 text-muted-foreground">Use the mobile number and birthday you wrote on your registration.</p>
          <form onSubmit={lookup} className="mt-8 grid gap-5 border border-border bg-card p-6" data-testid="member-lookup-form">
            <Field id="lookup-mobile" label="Mobile No.:" placeholder="0917 123 4567" inputMode="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} />
            <Field id="lookup-birthday" label="Birthday:">
              <BirthdayPicker value={birthday} onChange={setBirthday} testid="lookup-birthday-picker" />
            </Field>
            <button type="submit" disabled={busy} className="inline-flex items-center justify-center gap-2 bg-primary px-6 py-3.5 text-sm font-extrabold uppercase tracking-wider text-primary-foreground disabled:opacity-60" data-testid="member-lookup-submit">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Find my membership
            </button>
            <p className="text-xs text-muted-foreground">Demo: try 0917 123 4567 · March 14, 1995 (sample member).</p>
          </form>
        </div>
        <div className="grid content-start gap-6" data-testid="member-results">
          {!result && (
            <div className="grid min-h-[200px] place-items-center lg:min-h-[300px] border border-dashed border-border p-10 text-center text-muted-foreground">
              Your plan, days left and recent check-ins will show here.
            </div>
          )}
          {result?.members.map((m) => <MembershipCard key={m.id} m={m} />)}
          {result && (
            <div className="border border-border bg-card p-6" data-testid="member-checkins">
              <p className="eyebrow mb-4 flex items-center gap-2"><History className="h-4 w-4" /> Recent check-ins</p>
              {result.checkins.length === 0 && <p className="text-sm text-muted-foreground">No check-ins yet.</p>}
              <ul className="divide-y divide-border">
                {result.checkins.map((c) => (
                  <li key={c.id} className="flex justify-between py-2.5 text-sm"><span>{fmtDateTime(c.at)}</span><span className="text-muted-foreground">Checked in</span></li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
