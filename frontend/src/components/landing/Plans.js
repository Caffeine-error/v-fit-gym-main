import { Link } from "react-router-dom";
import { Flame, Wifi, Footprints, ArrowUpRight, IdCard } from "lucide-react";
import usePlans from "@/hooks/usePlans";
import { peso } from "@/lib/api";
import { Skeleton } from "@/components/ui/skeleton";

const noteIcon = (n) => (n.includes("WiFi") ? Wifi : n.includes("ID") ? IdCard : Footprints);

const PlanCard = ({ plan, regularSessionPrice, feature }) => {
  const savings = regularSessionPrice && plan.duration_days >= 90
    ? Math.max(0, plan.duration_days * regularSessionPrice - plan.price)
    : 0;

  return (
  <div
    className={`lift relative flex flex-col border border-border bg-card p-5 xs:p-6 ${feature ? "hover:bg-accent/40 focus-within:bg-accent/40 active:bg-accent/40" : ""}`}
    data-testid={`plan-card-${plan.id}`}
  >
    {plan.tag && (
      <span className="absolute -top-3 right-4 inline-flex items-center gap-1 bg-primary px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-primary-foreground">
        <Flame className="h-3 w-3" /> {plan.tag}
      </span>
    )}
    <p className="text-xs font-bold uppercase tracking-[0.2em] text-muted-foreground">{plan.name}</p>
    <p className="mt-4 font-display text-5xl leading-none xs:text-6xl">
      {peso(plan.price)} <span className="font-body text-sm font-medium text-muted-foreground">{plan.unit}</span>
    </p>
    {savings > 0 && (
      <p className="mt-3 text-xs font-bold text-primary" data-testid={`plan-savings-${plan.id}`}>
        Save up to {peso(savings)}*
      </p>
    )}
    <ul className="mt-5 flex-1 space-y-2">
      {plan.notes.map((n) => {
        const Icon = noteIcon(n);
        return (
          <li key={n} className="flex items-center gap-2 text-sm text-muted-foreground"><Icon className="h-4 w-4 text-primary" /> {n}</li>
        );
      })}
    </ul>
    <Link to={`/register?plan=${plan.id}`} className="mt-6 inline-flex items-center justify-between border-t border-border pt-4 text-sm font-bold uppercase tracking-wider hover:text-primary" data-testid={`plan-register-${plan.id}`}>
      Register for this <ArrowUpRight className="h-4 w-4" />
    </Link>
  </div>
  );
};

export const Plans = () => {
  const { data, isPending, isError, refetch } = usePlans();
  return (
    <section id="plans" className="scroll-mt-20 py-16 sm:py-20 lg:py-28 short:py-12" data-testid="plans-section">
      <div className="safe-x mx-auto max-w-7xl lg:px-8">
        <div className="mb-12 flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div>
            <p className="eyebrow mb-3">Membership rates</p>
            <h2 className="font-display text-[clamp(2.4rem,11vw,3rem)] uppercase sm:text-6xl lg:text-7xl">Free membership. <br /><span className="text-primary">Honest peso prices.</span></h2>
          </div>
          <div className="max-w-sm text-sm text-muted-foreground">
            <p>Optional treadmill use: +₱50 on Monthly, Student/Senior, 2-month, and 3-month plans. Student/Senior discount requires a valid ID.</p>
            <p className="mt-2 text-xs">*Based on one ₱99 visit per day; actual savings vary. Add-ons excluded.</p>
          </div>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4 short:grid-cols-3">
          {isPending && Array.from({ length: 7 }).map((_, i) => <Skeleton key={i} className="h-64" />)}
          {isError && (
            <div className="col-span-full border border-border bg-card p-6 text-sm" role="alert" data-testid="plans-load-error">
              <p className="font-semibold">Membership rates are temporarily unavailable.</p>
              <p className="mt-1 text-muted-foreground">Check your connection and try again.</p>
              <button type="button" onClick={() => { void refetch(); }} className="mt-4 border border-border px-4 py-2 font-bold uppercase tracking-wider hover:border-primary hover:text-primary">
                Try again
              </button>
            </div>
          )}
          {data?.plans.map((p) => (
            <PlanCard
              key={p.id}
              plan={p}
              regularSessionPrice={data.plans.find((session) => session.id === "regular-session")?.price}
              feature={p.id === "monthly"}
            />
          ))}
          {data && (
            <Link to="/register" className="lift group flex flex-col justify-between bg-primary p-6 text-primary-foreground" data-testid="plans-free-membership-tile">
              <p className="font-display text-5xl leading-none">Free Membership!!!</p>
              <p className="mt-4 text-sm font-semibold">Pick a plan, sign the waiver online, then pay at the desk.</p>
              <span className="mt-6 inline-flex items-center justify-between border-t border-primary-foreground/30 pt-4 text-sm font-extrabold uppercase tracking-wider">
                Register now <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </span>
            </Link>
          )}
        </div>
      </div>
    </section>
  );
};
