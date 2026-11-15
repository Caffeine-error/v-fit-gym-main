import { useState } from "react";
import { CalendarIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";

const toIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const BirthdayPicker = ({ value, onChange, testid = "birthday-picker", invalid }) => {
  const [open, setOpen] = useState(false);
  const selected = value ? new Date(`${value}T00:00:00`) : undefined;
  const thisYear = new Date().getFullYear();
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-testid={testid}
          className={`flex h-11 w-full items-center justify-between border bg-background px-3 text-left text-sm transition-colors hover:border-primary ${invalid ? "border-warn" : "border-input"}`}
        >
          <span className={selected ? "" : "text-muted-foreground"}>
            {selected ? selected.toLocaleDateString("en-PH", { month: "long", day: "numeric", year: "numeric" }) : "Pick your birthday"}
          </span>
          <CalendarIcon className="h-4 w-4 text-primary" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start" data-testid={`${testid}-popover`}>
        <Calendar
          mode="single"
          selected={selected}
          defaultMonth={selected || new Date(thisYear - 20, 0, 1)}
          onSelect={(d) => {
            if (d) {
              onChange(toIso(d));
              setOpen(false);
            }
          }}
          captionLayout="dropdown"
          fromYear={1930}
          toYear={thisYear}
          disabled={{ after: new Date() }}
          classNames={{
            caption_label: "hidden",
            caption_dropdowns: "flex gap-2",
            dropdown: "border border-border bg-background px-2 py-1 text-sm text-foreground",
            vhidden: "sr-only",
          }}
        />
      </PopoverContent>
    </Popover>
  );
};
