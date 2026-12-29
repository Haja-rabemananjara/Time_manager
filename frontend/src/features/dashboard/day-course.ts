import type { Schedule } from "@/features/planning/types";
import { dayOf, minutesOfDay, type Day } from "@/lib/day";

import { formatMinutes } from "./format";
import type { OpenClock } from "./hooks/use-clock";

/** Without a slot planned today, the day drawn is the usual office day. */
export const USUAL_START = 8 * 60;
export const USUAL_END = 18 * 60;

/** A stretch of the day, as positions along the arc (0 = start, 1 = end). */
export type Stretch = { from: number; to: number };

export type DayCourse = {
  /** Start and end of the day drawn, in minutes since midnight. */
  start: number;
  end: number;
  /** True when the hours come from today's slot, not the usual day. */
  planned: boolean;
  /** Where the sun stands now. */
  now: number;
  /** Times clocked in today, open ones running until now. */
  worked: Stretch[];
  /** First arrival of the day, on the arc, or null before any clock in. */
  arrival: number | null;
  workedMinutes: number;
  caption: string;
};

/** "9 h", "8 h 42": the clock time of minutes since midnight. */
export function formatClock(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return rest === 0
    ? `${hours} h`
    : `${hours} h ${String(rest).padStart(2, "0")}`;
}

const hhmm = (time: string) => {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
};

/**
 * Today's working day: its hours (today's work slot, or the usual day),
 * the times clocked in and where the sun stands. Null on a day off.
 */
export function describeCourse(
  today: Day,
  now: Date,
  slots: Schedule[],
  clocks: OpenClock[],
): DayCourse | null {
  const own = slots.filter((slot) => slot.date === today);
  const work = own.filter((slot) => slot.type === "work");
  if (own.length > 0 && work.length === 0) return null;

  const planned = work.length > 0;
  const start = planned
    ? Math.min(...work.map((slot) => hhmm(slot.planned_start)))
    : USUAL_START;
  const end = planned
    ? Math.max(...work.map((slot) => hhmm(slot.planned_end)))
    : USUAL_END;
  const length = end - start;
  const at = (minutes: number) =>
    Math.min(Math.max((minutes - start) / length, 0), 1);
  const current = minutesOfDay(now);

  const todays = clocks
    .filter((clock) => dayOf(clock.clock_in) === today)
    .map((clock) => ({
      from: minutesOfDay(clock.clock_in),
      to: clock.clock_out ? minutesOfDay(clock.clock_out) : current,
    }))
    .sort((a, b) => a.from - b.from);
  const workedMinutes = todays.reduce(
    (total, stretch) => total + Math.max(stretch.to - stretch.from, 0),
    0,
  );
  const first = todays.at(0)?.from ?? null;

  const parts: string[] = [];
  if (first !== null) parts.push(`Arrivée à ${formatClock(first)}`);
  else if (current < start) parts.push(`Début prévu à ${formatClock(start)}`);
  else parts.push("Pas encore pointé");
  parts.push(
    current >= end && first !== null
      ? "Journée terminée"
      : `Fin prévue à ${formatClock(end)}`,
  );
  if (workedMinutes > 0) parts.push(`${formatMinutes(workedMinutes)} pointées`);

  return {
    start,
    end,
    planned,
    now: at(current),
    worked: todays.map((stretch) => ({
      from: at(stretch.from),
      to: at(stretch.to),
    })),
    arrival: first === null ? null : at(first),
    workedMinutes,
    caption: parts.join(" · "),
  };
}
