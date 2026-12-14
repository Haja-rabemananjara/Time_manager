import { CalendarDaysIcon, ChevronDownIcon } from "lucide-react";
import { useState } from "react";
import type { DateRange } from "react-day-picker";
import { fr } from "react-day-picker/locale";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { fromPickerDate, toPickerDate, type Day } from "@/lib/day";

import { monthRange, rangeLabel, weekRange, type Range } from "../insights";

/** Period picker: quick choices plus a range calendar (shared Popover and Calendar). */
export function DateRangeFilter({
  value,
  today,
  onChange,
}: {
  value: Range;
  today: Day;
  onChange: (range: Range) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange | undefined>();

  const presets: { label: string; range: Range }[] = [
    { label: "Cette semaine", range: weekRange(today) },
    { label: "Semaine dernière", range: weekRange(today, -1) },
    { label: "Ce mois", range: monthRange(today) },
  ];

  function pick(range: Range) {
    onChange(range);
    setDraft(undefined);
    setOpen(false);
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setDraft(undefined);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="lg"
          className="font-semibold shadow-xs"
          aria-label={`Période : ${rangeLabel(value)}. Changer la période.`}
        >
          <CalendarDaysIcon aria-hidden />
          {rangeLabel(value)}
          <ChevronDownIcon aria-hidden className="opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        aria-label="Choisir la période"
        className="w-auto p-0"
        align="end"
      >
        <div className="flex flex-wrap gap-1 border-b border-border p-2">
          {presets.map((preset) => (
            <Button
              key={preset.label}
              variant="ghost"
              size="sm"
              onClick={() => pick(preset.range)}
            >
              {preset.label}
            </Button>
          ))}
        </div>
        <Calendar
          mode="range"
          locale={fr}
          weekStartsOn={1}
          numberOfMonths={1}
          defaultMonth={toPickerDate(value.from)}
          selected={
            draft ?? {
              from: toPickerDate(value.from),
              to: toPickerDate(value.to),
            }
          }
          onSelect={(range) => {
            setDraft(range);
            if (range?.from && range.to && range.from < range.to) {
              pick({
                from: fromPickerDate(range.from),
                to: fromPickerDate(range.to),
              });
            }
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
