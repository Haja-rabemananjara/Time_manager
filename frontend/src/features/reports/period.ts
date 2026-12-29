import {
  addDays,
  addMonths,
  formatDay as formatDayIn,
  monthOf,
  startOfMonth,
  startOfWeek,
  today as currentDay,
  yearOf,
  type Day,
} from "@/lib/day";

export type PeriodKey = "week" | "month" | "quarter" | "year";

export const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: "week", label: "Semaine" },
  { key: "month", label: "Mois" },
  { key: "quarter", label: "Trimestre" },
  { key: "year", label: "Année" },
];

/** What the KPIs are compared with, as the API names it. */
export type CompareKey = "previous" | "year" | "custom";

export const COMPARES: Record<
  CompareKey,
  { option: string; short: string; long: string }
> = {
  previous: {
    option: "Période précédente",
    short: "Période précédente",
    long: "la période précédente",
  },
  year: {
    option: "Année précédente",
    short: "Même période N-1",
    long: "la même période l'an dernier",
  },
  // Labels of a custom comparison are the chosen period's own name.
  custom: { option: "Autre période", short: "", long: "" },
};

/** How far back the custom comparison list goes, per kind of period. */
export const PAST_CHOICES: Record<PeriodKey, number> = {
  week: 26,
  month: 24,
  quarter: 8,
  year: 5,
};

/** First day of the period holding `day`. */
function periodStart(period: PeriodKey, day: Day): Day {
  switch (period) {
    case "week":
      return startOfWeek(day);
    case "month":
      return startOfMonth(day);
    case "quarter":
      return addMonths(day, -(monthOf(day) % 3));
    case "year":
      return `${yearOf(day)}-01-01`;
  }
}

/** Number of months in a period that is not a week. */
const MONTHS = { month: 1, quarter: 3, year: 12 } as const;

/**
 * A period as ISO dates, bounds included. `offset` 0 is the current period up
 * to `today`; 1 is the whole period before, and so on.
 */
export function periodRange(
  period: PeriodKey,
  today: Day = currentDay(),
  offset = 0,
): { from: Day; to: Day } {
  const start = periodStart(period, today);
  if (offset === 0) return { from: start, to: today };
  if (period === "week") {
    const from = addDays(start, -7 * offset);
    return { from, to: addDays(from, 6) };
  }
  const months = MONTHS[period];
  const from = addMonths(start, -months * offset);
  return { from, to: addDays(addMonths(from, months), -1) };
}

/** "Semaine du 19 octobre", "Octobre 2026", "T4 2026" or "2026". */
export function periodLabel(period: PeriodKey, from: Day): string {
  switch (period) {
    case "week":
      return `Semaine du ${formatDay(from)}`;
    case "month": {
      const label = formatDayIn(from, { month: "long", year: "numeric" });
      return label.charAt(0).toUpperCase() + label.slice(1);
    }
    case "quarter":
      return `T${Math.floor(monthOf(from) / 3) + 1} ${yearOf(from)}`;
    case "year":
      return String(yearOf(from));
  }
}

/** "2026-10-01" -> "1 octobre". */
export function formatDay(iso: Day): string {
  return formatDayIn(iso, { day: "numeric", month: "long" });
}
