import { Link } from "react-router-dom";
import { Dumbbell, HandHeart, MapPin, QrCode, ShieldAlert, UsersRound } from "lucide-react";
import { GYM } from "@/data/gym";

export const HoursPayment = () => {
  return (
    <section id="hours" className="scroll-mt-20 border-t border-border bg-card py-16 sm:py-20 lg:py-28 short:py-12" data-testid="hours-section">
      <div className="safe-x mx-auto grid max-w-7xl gap-6 md:grid-cols-2 lg:grid-cols-3 lg:px-8">
        <div className="flex h-full flex-col border border-border p-6 xs:p-8" data-testid="gym-benefits-card">
          <p className="eyebrow mb-3">The V-Fit community</p>
          <h3 className="font-display text-4xl uppercase xs:text-5xl">Train in good company</h3>
          <div className="mt-6 flex flex-1 flex-col justify-evenly">
            <div className="flex items-start gap-4 border-t border-border py-5">
              <Dumbbell className="mt-1 h-6 w-6 shrink-0 text-primary" />
              <div>
                <p className="font-bold uppercase tracking-wide">Well-maintained equipment</p>
                <p className="mt-1 text-sm text-muted-foreground">Reliable equipment for your everyday training.</p>
              </div>
            </div>
            <div className="flex items-start gap-4 border-t border-border py-5">
              <UsersRound className="mt-1 h-6 w-6 shrink-0 text-primary" />
              <div>
                <p className="font-bold uppercase tracking-wide">Supportive members</p>
                <p className="mt-1 text-sm text-muted-foreground">A welcoming community that helps make each visit better.</p>
              </div>
            </div>
            <div className="flex items-start gap-4 border-t border-border py-5">
              <HandHeart className="mt-1 h-6 w-6 shrink-0 text-primary" />
              <div>
                <p className="font-bold uppercase tracking-wide">Helpful coaches</p>
                <p className="mt-1 text-sm text-muted-foreground">Friendly support from coaches while you train at the gym.</p>
              </div>
            </div>
          </div>
        </div>
        <div className="flex flex-col border border-border p-6 xs:p-8">
          <p className="eyebrow mb-3">How to pay</p>
          <h3 className="font-display text-4xl uppercase xs:text-5xl">Payment first policy</h3>
          <p className="mt-2 font-display text-3xl text-primary">No payment, no gym.</p>
          <div className="mt-6 flex items-start gap-4 border-t border-border pt-6">
            <QrCode className="h-10 w-10 shrink-0 text-primary" />
            <p className="text-sm text-muted-foreground">Pay at the front desk in cash or scan our <span className="font-semibold text-foreground">Metrobank / InstaPay QR</span> (account: <span className="font-mono text-foreground">{GYM.payee}</span>). Transfer fees may apply.</p>
          </div>
          <div className="mt-6 flex items-start gap-4 border-t border-border pt-6">
            <ShieldAlert className="h-10 w-10 shrink-0 text-primary" />
            <p className="text-sm text-muted-foreground">Register online first, then pay at the desk. Staff activate your membership once paid.</p>
          </div>
          <Link to="/register" className="mt-auto pt-8 text-sm font-bold uppercase tracking-wider text-primary hover:underline" data-testid="payment-register-link">Start my registration →</Link>
        </div>
        <div className="flex flex-col border border-border md:col-span-2 lg:col-span-1">
          <iframe title="V-Fit Gym location map" src={GYM.map} className="h-64 w-full flex-1 grayscale" loading="lazy" data-testid="location-map" />
          <div className="flex items-start gap-3 p-6">
            <MapPin className="mt-1 h-5 w-5 text-primary" />
            <div>
              <p className="font-display text-3xl uppercase">{GYM.fullName}</p>
              <p className="text-sm text-muted-foreground">{GYM.cityLong}</p>
              <p className="mt-1 text-xs text-muted-foreground">Exact street address to be added.</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
