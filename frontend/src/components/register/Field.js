import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Field = ({ id, label, error, children, ...props }) => (
  <div className="grid gap-1.5">
    <Label htmlFor={id} className="text-xs font-bold uppercase tracking-[0.18em]">{label}</Label>
    {children || (
      <Input id={id} className={`h-11 rounded-none bg-background ${error ? "border-warn" : ""}`} data-testid={`field-${id}`} {...props} />
    )}
    {error && <p className="text-xs font-semibold text-warn" data-testid={`error-${id}`}>{error}</p>}
  </div>
);
