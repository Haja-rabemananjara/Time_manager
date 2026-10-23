import { formatMinutes } from "@/features/dashboard/format";
import { cn } from "@/lib/utils";

import type { WeekTotal } from "../breakdown";

const hours = (value: number) => formatMinutes(Math.round(value * 60));

/** Hours worked per week as vertical bars; incomplete weeks are lighter. */
export function WeeklyHoursChart({ weeks }: { weeks: WeekTotal[] }) {
  if (weeks.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Aucune heure travaillée sur cette période.
      </p>
    );
  }
  const max = Math.max(1, ...weeks.map((week) => week.hours)) * 1.15;
  const summary = weeks
    .map((week) => `${week.label} (${week.range}) : ${hours(week.hours)}`)
    .join(", ");

  return (
    <figure>
      <div
        role="img"
        aria-label={`Heures travaillées par semaine, en heures. ${summary}.`}
        className="flex h-56 items-end gap-3 border-b border-border sm:gap-5"
      >
        {weeks.map((week) => (
          <div
            key={week.weekStart}
            aria-hidden
            className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
          >
            <span className="text-xs text-muted-foreground tabular-nums">
              {hours(week.hours)}
            </span>
            <span
              className={cn(
                "w-full max-w-16 rounded-t-md",
                week.partial ? "bg-primary/35" : "bg-primary",
              )}
              style={{
                height: `${Math.max((week.hours / max) * 100, week.hours ? 3 : 0)}%`,
              }}
            />
          </div>
        ))}
      </div>
      <div aria-hidden className="mt-2 flex gap-3 sm:gap-5">
        {weeks.map((week) => (
          <div key={week.weekStart} className="min-w-0 flex-1 text-center">
            <p className="truncate text-xs font-medium">{week.label}</p>
            <p className="truncate text-[11px] text-muted-foreground">
              {week.range}
            </p>
          </div>
        ))}
      </div>
    </figure>
  );
}
