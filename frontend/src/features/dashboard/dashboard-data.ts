import type { ClockSummary } from "@/features/clocks/api";
import type { ArrivalsReport } from "@/features/reports/hooks/use-arrivals";
import type { GlobalReport } from "@/features/reports/types";
import type { Day } from "@/lib/day";

import { workWeek } from "./format";
import type { OpenClock } from "./hooks/use-clock";
import type { ClockEvent, DayHours, MonthFigures } from "./types";

const HISTORY_LENGTH = 6;

/** The API counts decimal hours, the dashboard minutes. */
export const toMinutes = (hours: number) => Math.round(hours * 60);

/** Monday to Friday, with 0 on the days nobody worked. */
export function weekHours(today: Day, summary: ClockSummary): DayHours[] {
  const worked = new Map(summary.days.map((day) => [day.date, day.hours]));
  return workWeek(today).map((date) => ({
    date,
    minutes: toMinutes(worked.get(date) ?? 0),
  }));
}

/** Last arrivals and departures, newest first; replaced clocks are left out. */
export function recentEvents(clocks: OpenClock[]): ClockEvent[] {
  return clocks
    .filter((clock) => clock.status !== "superseded")
    .flatMap((clock): ClockEvent[] => [
      { type: "in", at: clock.clock_in },
      ...(clock.clock_out
        ? [{ type: "out" as const, at: clock.clock_out }]
        : []),
    ])
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, HISTORY_LENGTH);
}

/** The same numbers as the reports page: the server owns the rules. */
export function monthFigures(
  report: GlobalReport,
  arrivals: ArrivalsReport,
): MonthFigures {
  const kpi = (key: string) =>
    report.kpis.find((item) => item.key === key)?.value ?? null;
  const balance = kpi("hours_balance");
  return {
    punctualityRate: kpi("punctuality"),
    lateCount: arrivals.late,
    overtimeMinutes: balance === null ? null : toMinutes(Math.max(0, balance)),
  };
}
