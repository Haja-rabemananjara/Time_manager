import { formatTime, isoWeek, toDateKey } from "@/features/dashboard/format";
import type { OpenClock } from "@/features/dashboard/hooks/use-clock";
import { rangeLabel, weekRange } from "@/features/manager/insights";
import type { WeekTotal } from "@/features/reports/breakdown";

import type { ClockSummary } from "./api";

export type ClockStats = {
  hours: number;
  days: number;
  /** Hours per worked day, 0 without any worked day. */
  dailyAverage: number;
  remoteDays: number;
  /** Clocks without a departure, closed by the end-of-day job. */
  toFix: number;
};

const SUPERSEDED = "superseded";

const localDay = (iso: string) => toDateKey(new Date(iso));

/** Key figures of the period; a replaced clock no longer counts. */
export function clockStats(
  summary: ClockSummary,
  clocks: OpenClock[],
): ClockStats {
  const kept = clocks.filter((clock) => clock.status !== SUPERSEDED);
  const remote = kept.filter((clock) => clock.work_mode === "remote");
  const days = summary.days.length;
  return {
    hours: summary.total_hours,
    days,
    dailyAverage: days === 0 ? 0 : summary.total_hours / days,
    remoteDays: new Set(remote.map((clock) => localDay(clock.clock_in))).size,
    toFix: kept.filter((clock) => clock.status === "incomplete").length,
  };
}

/** Worked hours per calendar week, for the shared weekly chart. */
export function weeklyHours(days: ClockSummary["days"]): WeekTotal[] {
  const weeks = new Map<string, WeekTotal>();
  for (const { date, hours } of days) {
    const day = new Date(`${date}T00:00:00`);
    const range = weekRange(day);
    const week = weeks.get(range.from);
    if (week) {
      week.hours += hours;
    } else {
      weeks.set(range.from, {
        weekStart: range.from,
        label: `S${isoWeek(day)}`,
        range: rangeLabel(range),
        hours,
        planned: null,
        partial: false,
      });
    }
  }
  return [...weeks.values()].sort((a, b) =>
    a.weekStart.localeCompare(b.weekStart),
  );
}

export type ClockRow = {
  id: string;
  day: string;
  arrival: string;
  departure: string;
  /** Minutes, null while the clock has no departure. */
  minutes: number | null;
  mode: string;
  status: string;
};

function statusLabel(clock: OpenClock) {
  if (clock.status === "incomplete") return "À régulariser";
  return clock.clock_out ? "Terminé" : "En cours";
}

/** One line per clock, in the order of the API (newest first). */
export function clockRows(clocks: OpenClock[]): ClockRow[] {
  return clocks
    .filter((clock) => clock.status !== SUPERSEDED)
    .map((clock) => ({
      id: clock.id,
      day: new Date(clock.clock_in).toLocaleDateString("fr-FR", {
        weekday: "short",
        day: "numeric",
        month: "short",
      }),
      arrival: formatTime(clock.clock_in),
      departure: clock.clock_out ? formatTime(clock.clock_out) : "--:--",
      minutes: clock.clock_out
        ? Math.round(
            (new Date(clock.clock_out).getTime() -
              new Date(clock.clock_in).getTime()) /
              60000,
          )
        : null,
      mode: clock.work_mode === "remote" ? "Télétravail" : "Bureau",
      status: statusLabel(clock),
    }));
}
