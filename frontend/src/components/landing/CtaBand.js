import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";

export const CtaBand = () => (
  <section className="noise relative overflow-hidden bg-ink py-16 text-white print:hidden sm:py-20 short:py-12" data-testid="cta-section">
    <div className="safe-x relative mx-auto flex max-w-7xl flex-col gap-10 lg:flex-row lg:items-center lg:justify-between lg:px-8">
      <div>
        <p className="mb-3 text-xs font-bold uppercase tracking-[0.25em] text-neon">WHAT ARE YOU WAITING FOR?</p>
        <h2 className="font-display text-[clamp(2.4rem,11vw,3rem)] uppercase sm:text-6xl lg:text-7xl">Sign the waiver online. <br />Start training today.</h2>
        <p className="mt-4 max-w-lg text-white/70">Fill in the same Waiver and Release you'd sign at the desk. Then pay at the counter and you're in.</p>
      </div>
      <div className="flex flex-col gap-4 sm:flex-row lg:flex-col">
        <Link to="/register" className="inline-flex items-center justify-center gap-3 bg-neon text-white px-8 py-5 text-sm font-extrabold uppercase tracking-wider transition-transform hover:-translate-y-0.5" data-testid="cta-register-button">
          Register now <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  </section>
);
