import { HandHeart, Dumbbell, BadgePercent } from "lucide-react";
import { WHY } from "@/data/gym";

const ICONS = [Dumbbell, BadgePercent, HandHeart];

export const WhyUs = () => (
  <section className="border-b border-border" data-testid="why-section">
    <div className="mx-auto grid max-w-7xl sm:grid-cols-2 lg:grid-cols-3">
      {WHY.map((w, i) => {
        const Icon = ICONS[i];
        return (
          <div key={w.title} className="group border-b border-border p-6 xs:p-8 sm:border-r sm:last:col-span-2 sm:last:border-r-0 lg:border-b-0 lg:last:col-span-1 lg:p-12" data-testid={`why-card-${i}`}>
            <div className="mb-6 flex items-center justify-between">
              <Icon className="h-8 w-8 text-primary transition-transform group-hover:-translate-y-1" />
              <span className="font-mono text-xs text-muted-foreground">0{i + 1}</span>
            </div>
            <h3 className="font-display text-4xl uppercase">{w.title}</h3>
            <p className="mt-3 text-base text-muted-foreground">“{w.text}”</p>
          </div>
        );
      })}
    </div>
  </section>
);
