import type { OpenClock } from "@/features/dashboard/hooks/use-clock";
import { rangeLabel, weekRange } from "@/features/manager/insights";
import type { WeekTotal } from "@/features/reports/breakdown";
import { dayOf, formatInstant, formatTime, isoWeek } from "@/lib/day";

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
    remoteDays: new Set(remote.map((clock) => dayOf(clock.clock_in))).size,
    toFix: kept.filter((clock) => clock.status === "incomplete").length,
  };
}

/** Worked hours per calendar week, for the shared weekly chart. */
export function weeklyHours(days: ClockSummary["days"]): WeekTotal[] {
  const weeks = new Map<string, WeekTotal>();
  for (const { date, hours } of days) {
    const range = weekRange(date);
    const week = weeks.get(range.from);
    if (week) {
      week.hours += hours;
    } else {
      weeks.set(range.from, {
        weekStart: range.from,
        label: `S${isoWeek(date)}`,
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
  /** The arrival, as the API gives it. */
  clockIn: string;
  clockOut: string | null;
  /** Left without a departure: the person can declare one. */
  fixable: boolean;
  /** Finished and recent enough: the person can ask to change its times. */
  correctable: boolean;
  /** Arrival or departure scanned at a kiosk. */
  kiosk: boolean;
};

/** Older clocks are refused by the API. */
export const MAX_CORRECTION_DAYS = 30;

function isCorrectable(clock: OpenClock, now: Date) {
  const age = now.getTime() - new Date(clock.clock_in).getTime();
  return clock.clock_out !== null && age < MAX_CORRECTION_DAYS * 86_400_000;
}

function statusLabel(clock: OpenClock) {
  if (clock.status === "incomplete") return "À régulariser";
  return clock.clock_out ? "Terminé" : "En cours";
}

/** One line per clock, in the order of the API (newest first). */
export function clockRows(clocks: OpenClock[], now = new Date()): ClockRow[] {
  return clocks
    .filter((clock) => clock.status !== SUPERSEDED)
    .map((clock) => ({
      id: clock.id,
      day: formatInstant(clock.clock_in, {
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
      clockIn: clock.clock_in,
      clockOut: clock.clock_out,
      fixable: clock.status === "incomplete",
      correctable: isCorrectable(clock, now),
      kiosk: clock.source === "qr" || clock.clock_out_source === "qr",
    }));
}
