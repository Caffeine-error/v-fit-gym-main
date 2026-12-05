import { Flame } from "lucide-react";
import { peso } from "@/lib/api";
import { Checkbox } from "@/components/ui/checkbox";

export const PlanPicker = ({ data, form, set, legacy = false }) => {
  const plan = data.plans.find((p) => p.id === form.plan_id);
  const total = (plan?.price || 0) + (form.treadmill && plan?.treadmill_addon ? data.treadmill_addon : 0);
  return (
    <div className="border border-border bg-card p-4 xs:p-6" data-testid="plan-picker">
      <p className="eyebrow mb-4">1 · Choose your plan</p>
      <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-1" role="radiogroup">
        {data.plans.map((p) => {
          const active = p.id === form.plan_id;
          return (
            <button
              type="button"
              key={p.id}
              role="radio"
              aria-checked={active}
              onClick={() => set({ plan_id: p.id, treadmill: p.treadmill_addon ? form.treadmill : false })}
              className={`flex min-h-[52px] items-center justify-between gap-3 border px-3 py-3 text-left xs:px-4 transition-colors ${active ? "border-primary bg-accent/60" : "border-border hover:border-primary/60"}`}
              data-testid={`plan-option-${p.id}`}
            >
              <span>
                <span className="block text-sm font-bold">{p.name}</span>
                {p.notes.length > 0 && <span className="block text-xs text-muted-foreground">{p.notes.join(" · ")}</span>}
              </span>
              <span className="flex items-center gap-2">
                {p.tag && <Flame className="h-4 w-4 text-primary" />}
                <span className="whitespace-nowrap font-display text-2xl">{peso(p.price)}</span>
              </span>
            </button>
          );
        })}
      </div>
      {plan?.treadmill_addon && (
        <label className="mt-4 flex cursor-pointer items-center gap-3 border border-border p-3 text-sm" data-testid="treadmill-addon">
          <Checkbox checked={form.treadmill} onCheckedChange={(v) => set({ treadmill: !!v })} data-testid="treadmill-addon-checkbox" />
          Add treadmill use <span className="ml-auto font-semibold">+{peso(data.treadmill_addon)}</span>
        </label>
      )}
      {plan?.id === "student-senior" && <p className="mt-3 text-xs font-semibold text-warn" data-testid="student-id-note">Bring your valid Student/Senior ID. No Valid ID, No Discount.</p>}
      <div className="mt-6 flex flex-wrap items-end justify-between gap-2 border-t border-border pt-5">
        <span className="text-xs font-bold uppercase tracking-[0.2em] text-muted-foreground">{legacy ? "Historical amount recorded" : "Amount to pay at the desk"}</span>
        <span className="font-display text-4xl text-primary xs:text-5xl" data-testid="registration-total">{peso(total)}</span>
      </div>
      <p className="mt-1 text-right text-xs text-muted-foreground">{legacy ? "This amount will be added to revenue on the historical registration date." : "Free Membership!!! No joining fee added."}</p>
    </div>
  );
};
