import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import axios from "axios";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Logo } from "@/components/site/Logo";
import { ThemeToggle } from "@/components/site/ThemeToggle";
import { Field } from "@/components/register/Field";
import { BirthdayPicker } from "@/components/register/BirthdayPicker";
import { SignaturePad } from "@/components/register/SignaturePad";
import { PlanPicker } from "@/components/register/PlanPicker";
import { SuccessPanel } from "@/components/register/SuccessPanel";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import usePlans from "@/hooks/usePlans";
import { API, apiError } from "@/lib/api";
import { WAIVER } from "@/data/gym";
import { useAuth } from "@/context/AuthContext";
import { isNativeApp } from "@/lib/api";
import { saveOfflineRegistration } from "@/lib/offlineStore";

const MOBILE_RX = /^(\+?63|0)9\d{9}$/;
const todayPH = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

function validate(f, oldMemberMode = false) {
  const e = {};
  if (f.name.trim().length < 2) e.name = "Please enter your full name";
  if (oldMemberMode && !f.registration_date) e.registration_date = "Choose the previous registration and payment date";
  else if (oldMemberMode && f.registration_date > todayPH()) e.registration_date = "The historical registration date cannot be in the future";
  if (f.address.trim().length < 3) e.address = "Please enter your address";
  if (!MOBILE_RX.test(f.mobile.replace(/[\s-]/g, ""))) e.mobile = "Enter a valid PH mobile number, e.g. 0917 123 4567";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim())) e.email = "Enter a valid email, e.g. juan@gmail.com";
  if (!f.birthday) e.birthday = "Please pick your birthday";
  if (!f.signature) e.signature = "Please sign the waiver";
  if (f.em_person.trim().length < 2) e.em_person = "Please enter a contact person";
  if (!MOBILE_RX.test(f.em_mobile.replace(/[\s-]/g, ""))) e.em_mobile = "Enter a valid PH mobile number";
  if (f.em_address.trim().length < 3) e.em_address = "Please enter their address";
  return e;
}

export default function Register() {
  const { logout, user } = useAuth();
  const navigate = useNavigate();
  const plans = usePlans();
  const data = plans.data;
  const [params] = useSearchParams();
  const oldMemberMode = params.get("type") === "old";
  const [form, setForm] = useState({
    plan_id: params.get("plan") || "monthly", treadmill: false, registration_date: todayPH(),
    name: "", address: "", mobile: "", email: "", birthday: "", signature: "", em_person: "", em_mobile: "", em_address: "", sms_consent: false,
  });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const bind = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (ev) => set({ [k]: ev.target.value }) });

  const submit = async (ev) => {
    ev.preventDefault();
    const e = validate(form, oldMemberMode);
    setErrors(e);
    if (Object.keys(e).length) {
      toast.error("Please complete the highlighted fields");
      return;
    }
    setBusy(true);
    try {
      const registration = {
        plan_id: form.plan_id, treadmill: form.treadmill,
        name: form.name, address: form.address, mobile: form.mobile, email: form.email.trim(), birthday: form.birthday, signature: form.signature,
        emergency: { contact_person: form.em_person, mobile: form.em_mobile, address: form.em_address }, agreed: true, sms_consent: form.sms_consent,
      };
      if (oldMemberMode) registration.registration_date = form.registration_date;
      const endpoint = oldMemberMode ? `${API}/admin/members/import-old` : `${API}/registrations`;
      const { data: member } = await axios.post(endpoint, registration, { withCredentials: true });
      setDone(member);
      window.scrollTo({ top: 0, behavior: "smooth" });
      toast.success(oldMemberMode ? "Historical member recorded as paid" : "Registration received");
    } catch (err) {
      if (isNativeApp() && !oldMemberMode && !err?.response && data) {
        try {
          const member = await saveOfflineRegistration({
            plan_id: form.plan_id, treadmill: form.treadmill, name: form.name, address: form.address,
            mobile: form.mobile, email: form.email.trim(), birthday: form.birthday, signature: form.signature,
            emergency: { contact_person: form.em_person, mobile: form.em_mobile, address: form.em_address },
            agreed: true, sms_consent: form.sms_consent,
          }, data);
          setDone(member);
          window.scrollTo({ top: 0, behavior: "smooth" });
          toast.success("Saved securely on this tablet; it will sync when connected.");
        } catch (storageError) { toast.error(storageError.message || apiError(err)); }
      } else toast.error(apiError(err));
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    await logout();
    navigate("/admin/login", { replace: true });
  };

  return (
    <div className="min-h-screen" data-testid="register-page">
      <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur-xl print:hidden">
        <div className="safe-x mx-auto flex max-w-7xl items-center justify-between gap-3 py-3 lg:px-8">
          <Logo to="/admin" />
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="hidden text-xs text-muted-foreground sm:inline">{user?.email}</span>
            <ThemeToggle />
            <button type="button" onClick={signOut} className="border border-border px-3 py-2 text-xs font-bold uppercase tracking-wider hover:border-primary">Log out</button>
          </div>
        </div>
      </header>
      <main className="safe-x mx-auto max-w-7xl py-10 sm:py-12 lg:px-8 lg:py-16">
        {done ? <SuccessPanel member={done} /> : (
          <>
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div><p className="eyebrow mb-2">Management · {oldMemberMode ? "Existing member" : "New member"}</p><h1 className="font-display text-5xl uppercase xs:text-6xl">{oldMemberMode ? "Register Old Member" : "Register New Member"}</h1><p className="mt-2 text-sm text-muted-foreground">{oldMemberMode ? "Enter the previous registration and payment date. The amount will be added to revenue for that date." : "Complete the member details and waiver at the front desk."}</p></div>
              <Link to="/admin" className="border border-border px-4 py-3 text-sm font-bold uppercase tracking-wider hover:border-primary">Back to dashboard</Link>
            </div>
            <form onSubmit={submit} className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]" noValidate data-testid="registration-form">
              <div className="lg:sticky lg:top-24 lg:self-start short:static">
                {data ? <PlanPicker data={data} form={form} set={set} legacy={oldMemberMode} /> : plans.isError ? (
                  <div className="border border-border bg-card p-5 text-sm" role="alert" data-testid="registration-plans-error">
                    <p className="font-semibold">Plan options could not be loaded.</p>
                    <p className="mt-1 text-muted-foreground">The registration form will be available when the server reconnects.</p>
                    <button type="button" onClick={() => { void plans.refetch(); }} className="mt-4 border border-border px-4 py-2 font-bold uppercase tracking-wider hover:border-primary hover:text-primary">
                      Try again
                    </button>
                  </div>
                ) : <Skeleton className="h-[520px]" />}
              </div>
              <div className="border border-border bg-card p-4 xs:p-6 sm:p-10" data-testid="waiver-document">
                <p className="eyebrow mb-4">2 · Read & sign</p>
                <h2 className="text-center font-display text-4xl uppercase xs:text-5xl">{WAIVER.title}</h2>
                <div className="mt-6 space-y-4 border-y border-border py-6 text-sm leading-relaxed text-foreground/90" data-testid="waiver-text">
                  {WAIVER.paragraphs.map((p) => <p key={p.slice(0, 20)}>{p}</p>)}
                </div>
                <div className="mt-8 grid gap-5">
                  {oldMemberMode && <Field id="registration_date" label="Previous registration and payment date:" error={errors.registration_date}>
                    <Input id="registration_date" type="date" value={form.registration_date} max={todayPH()} onChange={(event) => set({ registration_date: event.target.value })} className={`h-11 rounded-none bg-background ${errors.registration_date ? "border-warn" : ""}`} data-testid="old-registration-date" />
                  </Field>}
                  <Field label="Name:" placeholder="Juan Dela Cruz" autoComplete="name" {...bind("name")} />
                  <Field label="Address:" placeholder="Barangay, Danao City, Cebu" autoComplete="street-address" {...bind("address")} />
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Field label="Mobile No.:" placeholder="0917 123 4567" inputMode="tel" autoComplete="tel" {...bind("mobile")} />
                    <Field label="Email:" type="email" placeholder="juan@gmail.com" autoComplete="email" inputMode="email" {...bind("email")} />
                  </div>
                  <label className="-mt-3 flex cursor-pointer items-start gap-3 text-xs leading-relaxed text-muted-foreground" htmlFor="sms-consent">
                    <input id="sms-consent" type="checkbox" checked={form.sms_consent} onChange={(e) => set({ sms_consent: e.target.checked })} className="mt-0.5 h-4 w-4 accent-primary" data-testid="sms-consent-checkbox" />
                    <span>The member agrees to receive automated membership text updates at this number. {data?.sms_enabled ? "SMS is configured." : "SMS delivery is not configured yet; registration will still be saved."}</span>
                  </label>
                  <Field id="birthday" label="Birthday:" error={errors.birthday}>
                    <BirthdayPicker value={form.birthday} onChange={(v) => set({ birthday: v })} invalid={!!errors.birthday} />
                  </Field>
                  <Field id="signature" label="Signature:" error={errors.signature}>
                    <SignaturePad onChange={(v) => set({ signature: v })} invalid={!!errors.signature} />
                  </Field>
                </div>
                <div className="mt-10 border-t border-border pt-8">
                  <h3 className="font-display text-3xl uppercase">In Case of Emergency</h3>
                  <div className="mt-5 grid gap-5">
                    <Field label="Contact Person:" placeholder="Full name" {...bind("em_person")} />
                    <Field label="Mobile No.:" placeholder="0917 123 4567" inputMode="tel" {...bind("em_mobile")} />
                    <Field label="Address:" placeholder="Their address" {...bind("em_address")} />
                  </div>
                </div>
                <button type="submit" disabled={busy || !data} className="mt-10 inline-flex w-full items-center justify-center gap-3 bg-primary px-8 py-4 text-sm font-extrabold uppercase tracking-wider text-primary-foreground transition-transform hover:-translate-y-0.5 disabled:opacity-60" data-testid="registration-submit-button">
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />} Sign & submit registration
                </button>
                <p className="mt-3 text-center text-xs text-muted-foreground">By signing, you confirm you have read the Waiver and Release above.</p>
              </div>
            </form>
          </>
        )}
      </main>
    </div>
  );
}
