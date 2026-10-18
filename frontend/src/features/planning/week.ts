import { toDateKey } from "@/features/dashboard/format";

import type { Absence, Schedule } from "./types";

/** Monday of the week containing `date`, at midnight. */
export function startOfWeek(date: Date): Date {
  const monday = new Date(date);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return monday;
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

/** The 7 days of the week starting on `monday`. */
export function weekDays(monday: Date): Date[] {
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

/** "19 au 25 octobre 2026", or "27 octobre au 2 novembre 2026". */
export function weekRangeLabel(monday: Date): string {
  const sunday = addDays(monday, 6);
  const end = sunday.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const sameMonth = monday.getMonth() === sunday.getMonth();
  const start = monday.toLocaleDateString(
    "fr-FR",
    sameMonth ? { day: "numeric" } : { day: "numeric", month: "long" },
  );
  return `${start} au ${end}`;
}

/** "lun." and "19" for the column headers. */
export function dayLabels(day: Date) {
  return {
    weekday: day
      .toLocaleDateString("fr-FR", { weekday: "short" })
      .replace(".", ""),
    long: day.toLocaleDateString("fr-FR", {
      weekday: "long",
      day: "numeric",
      month: "long",
    }),
    number: String(day.getDate()),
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
    .filter((slot) => slot.type === "work")
    .reduce(
      (sum, slot) => sum + slotMinutes(slot.planned_start, slot.planned_end),
      0,
    );
}

/** Slots of one person on one day, sorted by start time. */
export function slotsOn(
  slots: Schedule[],
  day: Date,
  userId?: string,
): Schedule[] {
  const key = toDateKey(day);
  return slots
    .filter((slot) => slot.date === key && (!userId || slot.user.id === userId))
    .sort((a, b) => a.planned_start.localeCompare(b.planned_start));
}

/** The absence covering `day` for this person, if any. */
export function absenceOn(
  absences: Absence[],
  day: Date,
  userId?: string,
): Absence | undefined {
  const key = toDateKey(day);
  return absences.find(
    (absence) =>
      absence.start_date <= key &&
      absence.end_date >= key &&
      (!userId || absence.user.id === userId),
  );
}
