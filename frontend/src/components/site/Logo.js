import { Link } from "react-router-dom";

export const Logo = ({ size = "h-11", withText = true, to = "/admin/login" }) => (
  <Link to={to} className="flex items-center gap-3 group" data-testid="brand-logo-link">
    <img src="/brand/logo.webp?v=3" alt="V-Fit Gym, Villamor Fitness Gym logo" className={`${size} w-auto bg-ink rounded-sm`} />
    {withText && (
      <span className="leading-none">
        <span className="hidden font-display text-xl tracking-wide xs:block xs:text-2xl">
          V-FIT <span className="text-primary">GYM</span>
        </span>
        <span className="hidden text-[10px] uppercase tracking-[0.22em] text-muted-foreground xs:block">Danao City · 6004</span>
      </span>
    )}
  </Link>
);
