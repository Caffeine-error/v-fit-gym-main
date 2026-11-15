import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Loader2, Lock } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Logo } from "@/components/site/Logo";
import { ThemeToggle } from "@/components/site/ThemeToggle";
import { Field } from "@/components/register/Field";
import { apiError, } from "@/lib/api";
import { IMAGES } from "@/data/gym";

export default function AdminLogin() {
  const { user, login } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  if (user) return <Navigate to="/admin" replace />;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await login(email, password);
      nav("/admin");
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2" data-testid="admin-login-page">
      <div className="relative hidden bg-ink lg:block">
        <img src={IMAGES.weights} alt="" className="absolute inset-0 h-full w-full object-cover opacity-40" />
        <div className="absolute bottom-12 left-12 text-white">
          <p className="font-display text-7xl uppercase">Management</p>
          <p className="text-white/70">Members, payments and check-ins for V-Fit Gym.</p>
        </div>
      </div>
      <div className="safe-x flex min-h-screen flex-col py-6 sm:p-12 lg:min-h-0">
        <div className="flex items-center justify-between"><Logo /><ThemeToggle /></div>
        <form onSubmit={submit} className="m-auto grid w-full max-w-sm gap-5 py-10" data-testid="admin-login-form">
          <Lock className="h-8 w-8 text-primary" />
          <h1 className="font-display text-5xl uppercase xs:text-6xl">Staff login</h1>
          <Field id="admin-email" label="Email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Field id="admin-password" label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <button type="submit" disabled={busy} className="inline-flex items-center justify-center gap-2 bg-primary px-6 py-3.5 text-sm font-extrabold uppercase tracking-wider text-primary-foreground disabled:opacity-60" data-testid="admin-login-submit">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Log in
          </button>
        </form>
      </div>
    </div>
  );
}
