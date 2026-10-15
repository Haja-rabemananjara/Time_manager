import { cn } from "@/lib/utils";

import { formatMinutes, toDateKey } from "../format";
import type { DayHours } from "../types";

const DAILY_TARGET = 7 * 60;

type WeekHoursChartProps = { week: DayHours[]; now: Date };

/** Hours worked each day of the week, as simple vertical bars. */
export function WeekHoursChart({ week, now }: WeekHoursChartProps) {
  const todayKey = toDateKey(now);
  const max = Math.max(DAILY_TARGET * 1.3, ...week.map((day) => day.minutes));

  return (
    <ul
      className="flex h-44 items-end gap-3 sm:gap-5"
      aria-label="Heures par jour"
    >
      {week.map((day) => {
        const date = new Date(`${day.date}T00:00:00`);
        const label = date.toLocaleDateString("fr-FR", { weekday: "short" });
        const isToday = day.date === todayKey;
        const height =
          day.minutes === 0 ? 0 : Math.max((day.minutes / max) * 100, 4);
        return (
          <li
            key={day.date}
            className="flex h-full flex-1 flex-col items-center justify-end gap-2"
          >
            <span className="text-xs text-muted-foreground tabular-nums">
              {day.minutes > 0 ? formatMinutes(day.minutes) : ""}
            </span>
            <div className="flex w-full max-w-12 flex-1 items-end rounded-md bg-muted">
              <div
                className={cn(
                  "w-full rounded-md transition-[height] duration-500",
                  isToday ? "bg-primary" : "bg-primary/35",
                )}
                style={{ height: `${height}%` }}
              />
            </div>
            <span
              className={cn(
                "text-xs capitalize",
                isToday
                  ? "font-semibold text-foreground"
                  : "text-muted-foreground",
              )}
            >
              {label.replace(".", "")}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
