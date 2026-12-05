import { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { API, apiError, isTabletLocalMode } from "@/lib/api";

const emptyForm = {
  name: "", address: "", mobile: "", email: "", birthday: "",
  emergency: { contact_person: "", mobile: "", address: "" }, sms_consent: false,
};

const Field = ({ label, name, value, onChange, type = "text", required = true, ...props }) => (
  <label className="grid gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
    {label}
    <Input name={name} type={type} value={value} onChange={onChange} required={required} className="h-11 rounded-none text-sm font-normal normal-case tracking-normal text-foreground" {...props} />
  </label>
);

export const MemberEditDialog = ({ memberId, onClose, onSaved }) => {
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    setForm(emptyForm);
    setError("");
    if (memberId) {
      setLoading(true);
      axios.get(`${API}/admin/members/${memberId}`, { withCredentials: true })
        .then(({ data }) => {
          if (!current) return;
          setForm({
            name: data.name || "", address: data.address || "", mobile: data.mobile || "",
            email: data.email || "", birthday: data.birthday || "",
            emergency: {
              contact_person: data.emergency?.contact_person || "",
              mobile: data.emergency?.mobile || "",
              address: data.emergency?.address || "",
            },
            sms_consent: Boolean(data.sms_consent),
          });
        })
        .catch((err) => { if (current) setError(apiError(err)); })
        .finally(() => { if (current) setLoading(false); });
    }
    return () => { current = false; };
  }, [memberId]);

  const update = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  const updateEmergency = (event) => setForm((current) => ({
    ...current,
    emergency: { ...current.emergency, [event.target.name]: event.target.value },
  }));

  const submit = async (event) => {
    event.preventDefault();
    if (!navigator.onLine && !isTabletLocalMode()) { setError("Connect to the gym server before editing member details."); return; }
    setSaving(true);
    setError("");
    try {
      await axios.patch(`${API}/admin/members/${memberId}`, {
        ...form,
        email: form.email.trim() || null,
        name: form.name.trim(),
        address: form.address.trim(),
        emergency: {
          contact_person: form.emergency.contact_person.trim(),
          mobile: form.emergency.mobile.trim(),
          address: form.emergency.address.trim(),
        },
      }, { withCredentials: true });
      toast.success("Member details updated");
      onSaved?.();
      onClose();
    } catch (err) {
      setError(apiError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={!!memberId} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-2xl overflow-y-auto rounded-none p-4 sm:p-6" data-testid="member-edit-dialog">
        <DialogHeader>
          <DialogTitle className="font-display text-4xl uppercase">Edit member details</DialogTitle>
          <DialogDescription>Correct contact, birthday, or emergency-contact information. Membership and payment details stay unchanged.</DialogDescription>
        </DialogHeader>
        {loading ? <p className="py-5 text-sm text-muted-foreground">Loading member details…</p> : (
          <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" data-testid="member-edit-form">
            <Field label="Full name" name="name" value={form.name} onChange={update} minLength={2} maxLength={120} />
            <Field label="Mobile number" name="mobile" value={form.mobile} onChange={update} type="tel" pattern="(\\+?63|0)9[0-9]{9}" title="Enter a valid Philippine mobile number" />
            <div className="sm:col-span-2"><Field label="Address" name="address" value={form.address} onChange={update} minLength={3} maxLength={300} /></div>
            <Field label="Email" name="email" value={form.email} onChange={update} type="email" required={false} />
            <Field label="Birthday" name="birthday" value={form.birthday} onChange={update} type="date" max={new Date().toISOString().slice(0, 10)} />
            <div className="sm:col-span-2"><p className="eyebrow border-b border-border pb-2">Emergency contact</p></div>
            <Field label="Contact person" name="contact_person" value={form.emergency.contact_person} onChange={updateEmergency} minLength={2} maxLength={120} />
            <Field label="Contact mobile" name="mobile" value={form.emergency.mobile} onChange={updateEmergency} type="tel" pattern="(\\+?63|0)9[0-9]{9}" title="Enter a valid Philippine mobile number" />
            <div className="sm:col-span-2"><Field label="Contact address" name="address" value={form.emergency.address} onChange={updateEmergency} minLength={3} maxLength={300} /></div>
            <label className="flex items-center gap-3 text-sm sm:col-span-2">
              <input type="checkbox" checked={form.sms_consent} onChange={(event) => setForm((current) => ({ ...current, sms_consent: event.target.checked }))} className="h-4 w-4 accent-primary" />
              Member has consented to SMS updates
            </label>
            {error && <p className="text-sm text-destructive sm:col-span-2" role="alert">{error}</p>}
            <DialogFooter className="gap-2 border-t border-border pt-4 sm:col-span-2">
              <button type="button" onClick={onClose} className="border border-border px-5 py-3 text-xs font-bold uppercase tracking-wider hover:border-primary">Cancel</button>
              <button type="submit" disabled={saving || loading} className="bg-primary px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-primary-foreground disabled:opacity-50" data-testid="member-edit-save">
                {saving ? "Saving…" : "Save changes"}
              </button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
};
