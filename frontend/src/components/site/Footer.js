import { Link } from "react-router-dom";
import { Facebook, MapPin } from "lucide-react";
import { GYM } from "@/data/gym";

export const Footer = () => (
  <footer className="print:hidden border-t border-border bg-card" data-testid="site-footer">
    <div className="safe-x mx-auto grid max-w-7xl gap-10 py-14 sm:grid-cols-2 md:grid-cols-[1.4fr_1fr_1fr] lg:px-8">
      <div className="flex items-start gap-4 sm:col-span-2 md:col-span-1">
        <img src="/brand/logo.webp?v=3" alt="V-Fit Gym logo" className="h-16 w-auto bg-ink xs:h-24" />
        <div>
          <p className="font-display text-3xl">V-FIT <span className="text-primary">GYM</span></p>
          <p className="text-sm text-muted-foreground">{GYM.fullName}</p>
          <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground"><MapPin className="h-4 w-4 text-primary" /> {GYM.cityLong}</p>
        </div>
      </div>
      <div>
        <p className="eyebrow mb-4">Follow us</p>
        <a href={GYM.facebook.url} target="_blank" rel="noreferrer" className="mb-3 flex items-center gap-3 text-sm hover:text-primary" data-testid="footer-facebook-link"><Facebook className="h-4 w-4" /> {GYM.facebook.label}</a>
      </div>
      <div>
        <p className="eyebrow mb-4">Quick links</p>
        <div className="flex flex-col gap-3 text-sm">
          <Link to="/register" className="hover:text-primary" data-testid="footer-register-link">Membership registration</Link>
          <Link to="/member" className="hover:text-primary" data-testid="footer-member-link">Check my membership</Link>
          <Link to="/admin/login" className="text-muted-foreground hover:text-primary" data-testid="footer-admin-link">Staff / management login</Link>
        </div>
      </div>
    </div>
    <div className="safe-bottom border-t border-border px-5 pt-5 text-center text-xs text-muted-foreground">
      © {new Date().getFullYear()} V-Fit Gym · Villamor Fitness Gym · Payment First Policy: No Payment, No Gym.
    </div>
  </footer>
);
