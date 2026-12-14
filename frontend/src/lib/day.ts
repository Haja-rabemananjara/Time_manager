/**
 * Civil days of PrimeBank, as "YYYY-MM-DD" strings.
 *
 * A day travels as a string from end to end. The machine's time zone is never
 * used: an instant from the server becomes a day of Europe/Paris (`dayOf`),
 * and day arithmetic runs on UTC midnights, where every day lasts 24 hours.
 * Date objects appear only at the edges: reading the clock, formatting, and
 * the calendar component (`toPickerDate` / `fromPickerDate`).
 */

/** "2026-12-07". */
export type Day = string;

/** The company's time zone: days and hours are those of Paris. */
export const ZONE = "Europe/Paris";

const DAY_MS = 86_400_000;

const parts = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/** Wall clock of Paris at an instant, as numbers. */
function parisClock(instant: Date) {
  const values = Object.fromEntries(
    parts
      .formatToParts(instant)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, Number(part.value)]),
  );
  return values as Record<
    "year" | "month" | "day" | "hour" | "minute" | "second",
    number
  >;
}

const pad = (value: number) => String(value).padStart(2, "0");

/** Paris day of an instant (ISO string, Date or milliseconds). */
export function dayOf(instant: string | number | Date): Day {
  const { year, month, day } = parisClock(new Date(instant));
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Today in Paris. */
export function today(now: Date = new Date()): Day {
  return dayOf(now);
}

/** UTC midnight of a day: a Date that only serves arithmetic and formatting. */
function utc(day: Day): Date {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date));
}

const fromUtc = (date: Date): Day => date.toISOString().slice(0, 10);

export function addDays(day: Day, count: number): Day {
  return fromUtc(new Date(utc(day).getTime() + count * DAY_MS));
}

/** First day of the month `count` months away. */
export function addMonths(day: Day, count: number): Day {
  const date = utc(day);
  return fromUtc(
    new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + count, 1)),
  );
}

/** Same day one year earlier or later; February 29th becomes the 28th. */
export function addYears(day: Day, count: number): Day {
  const [year, month, date] = day.split("-").map(Number);
  const target = new Date(Date.UTC(year + count, month - 1, date));
  if (target.getUTCMonth() !== month - 1) target.setUTCDate(0);
  return fromUtc(target);
}

/** 0 for Monday to 6 for Sunday. */
export function weekday(day: Day): number {
  return (utc(day).getUTCDay() + 6) % 7;
}

export const isWeekend = (day: Day) => weekday(day) >= 5;

export const startOfWeek = (day: Day): Day => addDays(day, -weekday(day));

export const startOfMonth = (day: Day): Day => `${day.slice(0, 7)}-01`;

/** Last day of the month of `day`. */
export const endOfMonth = (day: Day): Day => addDays(addMonths(day, 1), -1);

/** Number of days from `from` to `to` (0 for the same day). */
export function daysBetween(from: Day, to: Day): number {
  return Math.round((utc(to).getTime() - utc(from).getTime()) / DAY_MS);
}

/** Every day from `from` to `to`, bounds included. */
export function daysFrom(from: Day, to: Day): Day[] {
  const count = daysBetween(from, to);
  return Array.from({ length: Math.max(0, count + 1) }, (_, index) =>
    addDays(from, index),
  );
}

export const yearOf = (day: Day) => Number(day.slice(0, 4));

/** 0 for January to 11 for December. */
export const monthOf = (day: Day) => Number(day.slice(5, 7)) - 1;

export const dateOf = (day: Day) => Number(day.slice(8, 10));

/** ISO 8601 week number (weeks start on Monday, week 1 holds January 4th). */
export function isoWeek(day: Day): number {
  const thursday = addDays(day, 3 - weekday(day));
  return Math.floor(
    (daysBetween(`${thursday.slice(0, 4)}-01-01`, thursday) + 7) / 7,
  );
}

/** Formats a day in French; the machine's time zone cannot shift it. */
export function formatDay(
  day: Day,
  options: Intl.DateTimeFormatOptions,
): string {
  return utc(day).toLocaleDateString("fr-FR", { ...options, timeZone: "UTC" });
}

/** "08:32": the Paris time of an instant. */
export function formatTime(instant: string | Date): string {
  return new Date(instant).toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: ZONE,
  });
}

/** Minutes since midnight on the clock of Paris. */
export function minutesOfDay(instant: string | Date): number {
  const { hour, minute } = parisClock(new Date(instant));
  return hour * 60 + minute;
}

/** Formats an instant in French, read in Paris. */
export function formatInstant(
  instant: string | Date,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Date(instant).toLocaleString("fr-FR", {
    ...options,
    timeZone: ZONE,
  });
}

/** The instant at which `time` ("HH:MM") strikes in Paris on `day`, as ISO. */
export function instantAt(day: Day, time = "00:00"): string {
  const [year, month, date] = day.split("-").map(Number);
  const [hours, minutes] = time.split(":").map(Number);
  const wall = Date.UTC(year, month - 1, date, hours, minutes);
  // Paris is ahead of UTC: start from the wall time read as UTC and take the
  // offset off. A second pass settles the days the clocks change.
  let instant = wall;
  for (let pass = 0; pass < 2; pass += 1) {
    const clock = parisClock(new Date(instant));
    const shown = Date.UTC(
      clock.year,
      clock.month - 1,
      clock.day,
      clock.hour,
      clock.minute,
    );
    instant -= shown - wall;
  }
  return new Date(instant).toISOString();
}

/** The calendar component works in the machine's zone: midnight of `day` there. */
export function toPickerDate(day: Day): Date {
  return new Date(yearOf(day), monthOf(day), dateOf(day));
}

/** The day a calendar component picked, read in the machine's zone. */
export function fromPickerDate(date: Date): Day {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
