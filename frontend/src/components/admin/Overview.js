import { useState } from "react";
import { Users, Clock3, AlertTriangle, Wallet, CalendarClock, LogIn } from "lucide-react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { peso } from "@/lib/api";

const Stat = ({ icon: Icon, label, value, testid, accent, detail }) => (
  <div className={`border p-3 xs:p-5 ${accent ? "border-primary bg-accent/40" : "border-border bg-card"}`} data-testid={testid}>
    <div className="flex items-center justify-between text-muted-foreground">
      <span className="text-[10px] font-bold uppercase tracking-[0.12em] xs:text-[11px] xs:tracking-[0.18em]">{label}</span>
      <Icon className="h-4 w-4 text-primary" />
    </div>
    <p className="mt-3 font-display text-3xl leading-none xs:text-4xl sm:text-5xl">{value}</p>
    {detail && <p className="mt-2 text-xs text-muted-foreground">{detail}</p>}
  </div>
);

const PERIODS = [
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "year", label: "Year" },
];

export const Overview = ({ stats }) => {
  const [period, setPeriod] = useState("month");
  const selected = stats.revenue_periods?.[period] || { total: 0, previous_total: 0, data: [] };
  const periodLabel = PERIODS.find((item) => item.id === period).label.toLowerCase();
  const change = selected.total - selected.previous_total;
  const comparison = `${peso(selected.previous_total)} previous ${periodLabel} · ${change >= 0 ? "+" : "−"}${peso(Math.abs(change))}`;

  return (
    <div className="grid gap-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-6">
        <Stat icon={Wallet} label={`Revenue this ${periodLabel}`} value={peso(selected.total)} testid="stat-revenue-period" accent detail={comparison} />
        <Stat icon={Wallet} label="Revenue today" value={peso(stats.revenue_today)} testid="stat-revenue-today" />
        <Stat icon={Users} label="Active members" value={stats.active} testid="stat-active" />
        <Stat icon={Clock3} label="Pending payment" value={stats.pending} testid="stat-pending" detail={`${peso(stats.pending_amount || 0)} awaiting`} />
        <Stat icon={CalendarClock} label="Expiring in 7 days" value={stats.expiring_soon} testid="stat-expiring" />
        <Stat icon={LogIn} label="Check-ins today" value={stats.checkins_today} testid="stat-checkins" />
      </div>
      <div className="border border-border bg-card p-4 sm:p-6" data-testid="revenue-chart">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="eyebrow">Revenue · {period === "week" ? "this week" : period === "month" ? "this month" : "this year"}</p>
            <p className="mt-1 text-xs text-muted-foreground">Collected membership and walk-in payments compared with the previous {periodLabel}. Unpaid registrations are excluded.</p>
          </div>
          <div className="flex border border-border p-1" role="group" aria-label="Revenue period">
            {PERIODS.map(({ id, label }) => (
              <button key={id} type="button" aria-pressed={period === id} onClick={() => setPeriod(id)}
                className={`px-3 py-2 text-xs font-bold uppercase tracking-wider transition-colors ${period === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
                data-testid={`revenue-period-${id}`}>{label}</button>
            ))}
          </div>
          {stats.expired > 0 && <span className="flex items-center gap-1.5 text-xs text-warn"><AlertTriangle className="h-3.5 w-3.5" /> {stats.expired} expired memberships</span>}
        </div>
        <div className="h-56 sm:h-64 3xl:h-80">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={selected.data}>
              <XAxis dataKey="label" stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} interval={period === "month" ? 4 : 0} />
              <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(v) => `₱${v}`} />
              <Tooltip cursor={{ fill: "hsl(var(--accent))" }} contentStyle={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 0 }} formatter={(v) => [peso(v), "Collected revenue"]} />
              <Bar dataKey="amount" fill="hsl(var(--primary))" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
