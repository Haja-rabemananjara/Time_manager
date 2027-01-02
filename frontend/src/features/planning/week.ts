import {
  addDays,
  dateOf,
  formatDay,
  isWeekend,
  monthOf,
  today as todayInParis,
  type Day,
} from "@/lib/day";
import { holidayName } from "@/lib/holidays";

import type { Absence, Schedule } from "./types";

/** The 7 days of the week starting on `monday`. */
export function weekDays(monday: Day): Day[] {
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

/** Remote work is asked for today or later, from Monday to Friday, not on a public holiday. */
export const canBeRemote = (day: Day, today: Day = todayInParis()) =>
  day >= today && !isWeekend(day) && holidayName(day) === null;

/** A work slot on a public holiday owes nothing, as in the reports. */
export const isOwedWork = (slot: Schedule) =>
  slot.type === "work" && holidayName(slot.date) === null;

/** "19 au 25 octobre 2026", or "27 octobre au 2 novembre 2026". */
export function weekRangeLabel(monday: Day): string {
  const sunday = addDays(monday, 6);
  const end = formatDay(sunday, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const sameMonth = monthOf(monday) === monthOf(sunday);
  const start = formatDay(
    monday,
    sameMonth ? { day: "numeric" } : { day: "numeric", month: "long" },
  );
  return `${start} au ${end}`;
}

/** "lun." and "19" for the column headers. */
export function dayLabels(day: Day) {
  return {
    weekday: formatDay(day, { weekday: "short" }).replace(".", ""),
    long: formatDay(day, { weekday: "long", day: "numeric", month: "long" }),
    number: String(dateOf(day)),
  };
}

/** "09:00:00" -> "09:00". */
export function shortTime(time: string): string {
  return time.slice(0, 5);
}

/** Minutes between two "HH:MM(:SS)" times of the same day. */
export function slotMinutes(start: string, end: string): number {
  const toMinutes = (time: string) => {
    const [hours, minutes] = time.split(":").map(Number);
    return hours * 60 + minutes;
  };
  return Math.max(0, toMinutes(end) - toMinutes(start));
}

/** Planned working minutes (type "work" only) in a list of slots. */
export function plannedMinutes(slots: Schedule[]): number {
  return slots
    .filter(isOwedWork)
    .reduce(
      (sum, slot) => sum + slotMinutes(slot.planned_start, slot.planned_end),
      0,
    );
}

/** Slots of one person on one day, sorted by start time. */
export function slotsOn(
  slots: Schedule[],
  day: Day,
  userId?: string,
): Schedule[] {
  return slots
    .filter((slot) => slot.date === day && (!userId || slot.user.id === userId))
    .sort((a, b) => a.planned_start.localeCompare(b.planned_start));
}

/** The absence covering `day` for this person, if any. */
export function absenceOn(
  absences: Absence[],
  day: Day,
  userId?: string,
): Absence | undefined {
  return absences.find(
    (absence) =>
      absence.start_date <= day &&
      absence.end_date >= day &&
      (!userId || absence.user.id === userId),
  );
}
