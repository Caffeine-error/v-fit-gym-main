import { useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { CalendarDays, CalendarRange, Calendar as CalendarYear, FileSpreadsheet, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calendar } from "@/components/ui/calendar";
import { API, apiError } from "@/lib/api";

const PERIODS = [
  { id: "daily", label: "Daily", Icon: CalendarDays, hint: "One day" },
  { id: "monthly", label: "Monthly", Icon: CalendarRange, hint: "Day-by-day totals" },
  { id: "yearly", label: "Yearly", Icon: CalendarYear, hint: "Month-by-month totals" },
];
const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleString("en-PH", { month: "long" }));
const pad = (n) => String(n).padStart(2, "0");

export const ReportsButton = () => {
  const now = new Date();
  const years = Array.from({ length: 6 }, (_, i) => String(now.getFullYear() - i));
  const [open, setOpen] = useState(false);
  const [period, setPeriod] = useState("daily");
  const [day, setDay] = useState(now);
  const [month, setMonth] = useState(String(now.getMonth()));
  const [year, setYear] = useState(String(now.getFullYear()));
  const [busy, setBusy] = useState(false);

  const isoDay = () => {
    if (period === "daily") return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
    if (period === "monthly") return `${year}-${pad(Number(month) + 1)}-01`;
    return `${year}-01-01`;
  };

  const generate = async () => {
    setBusy(true);
    try {
      const res = await axios.get(`${API}/admin/reports`, { params: { period, day: isoDay() }, responseType: "blob", withCredentials: true });
      const name = (res.headers["content-disposition"] || "").match(/filename="(.+)"/)?.[1] || `V-Fit_${period}_report.xlsx`;
      const url = URL.createObjectURL(res.data);
      const a = Object.assign(document.createElement("a"), { href: url, download: name });
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`${PERIODS.find((p) => p.id === period).label} report downloaded`);
      setOpen(false);
    } catch (e) {
      toast.error(apiError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button type="button" className="inline-flex h-11 items-center justify-center gap-2 bg-primary px-5 text-sm font-extrabold uppercase tracking-wider text-primary-foreground transition-transform hover:-translate-y-0.5" data-testid="generate-reports-button">
          <FileSpreadsheet className="h-4 w-4" /> Generate reports
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-lg overflow-y-auto rounded-none p-4 sm:p-6" data-testid="reports-dialog">
        <DialogHeader>
          <DialogTitle className="font-display text-4xl uppercase">Generate report</DialogTitle>
          <DialogDescription>Check-ins, payments, walk-ins and new registrations as an Excel file.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-3 gap-2" role="radiogroup">
          {PERIODS.map(({ id, label, Icon, hint }) => (
            <button key={id} type="button" role="radio" aria-checked={period === id} onClick={() => setPeriod(id)}
              className={`flex flex-col items-start gap-1 border p-3 text-left transition-colors ${period === id ? "border-primary bg-accent/60" : "border-border hover:border-primary/60"}`}
              data-testid={`report-period-${id}`}>
              <Icon className="h-5 w-5 text-primary" />
              <span className="text-sm font-bold uppercase tracking-wider">{label}</span>
              <span className="hidden text-[11px] text-muted-foreground xs:block">{hint}</span>
            </button>
          ))}
        </div>
        <div className="border border-border p-3" data-testid="report-range-picker">
          {period === "daily" && (
            <div className="flex justify-center">
              <Calendar mode="single" selected={day} onSelect={(d) => d && setDay(d)} disabled={{ after: now }} defaultMonth={day} />
            </div>
          )}
          {period !== "daily" && (
            <div className={`grid gap-3 ${period === "monthly" ? "xs:grid-cols-2" : ""}`}>
              {period === "monthly" && (
                <Select value={month} onValueChange={setMonth}>
                  <SelectTrigger className="h-11 rounded-none" data-testid="report-month-select"><SelectValue /></SelectTrigger>
                  <SelectContent>{MONTHS.map((m, i) => <SelectItem key={m} value={String(i)}>{m}</SelectItem>)}</SelectContent>
                </Select>
              )}
              <Select value={year} onValueChange={setYear}>
                <SelectTrigger className="h-11 rounded-none" data-testid="report-year-select"><SelectValue /></SelectTrigger>
                <SelectContent>{years.map((y) => <SelectItem key={y} value={y}>{y}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
        </div>
        <button type="button" onClick={generate} disabled={busy} className="inline-flex h-12 w-full items-center justify-center gap-2 bg-primary text-sm font-extrabold uppercase tracking-wider text-primary-foreground disabled:opacity-60" data-testid="report-download-button">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />} Download Excel
        </button>
      </DialogContent>
    </Dialog>
  );
};
