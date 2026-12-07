import { toDateKey } from "@/features/dashboard/format";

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

/**
 * A period as ISO dates, bounds included. `offset` 0 is the current period up
 * to `today`; 1 is the whole period before, and so on.
 */
export function periodRange(
  period: PeriodKey,
  today: Date = new Date(),
  offset = 0,
): { from: string; to: string } {
  const start = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  switch (period) {
    case "week":
      start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
      break;
    case "month":
      start.setDate(1);
      break;
    case "quarter":
      start.setMonth(start.getMonth() - (start.getMonth() % 3), 1);
      break;
    case "year":
      start.setMonth(0, 1);
      break;
  }
  if (offset === 0) return { from: toDateKey(start), to: toDateKey(today) };

  const year = start.getFullYear();
  const month = start.getMonth();
  let from: Date;
  let to: Date;
  switch (period) {
    case "week":
      from = new Date(year, month, start.getDate() - 7 * offset);
      to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 6);
      break;
    case "month":
      from = new Date(year, month - offset, 1);
      to = new Date(year, month - offset + 1, 0);
      break;
    case "quarter":
      from = new Date(year, month - 3 * offset, 1);
      to = new Date(year, month - 3 * offset + 3, 0);
      break;
    case "year":
      from = new Date(year - offset, 0, 1);
      to = new Date(year - offset, 11, 31);
      break;
  }
  return { from: toDateKey(from), to: toDateKey(to) };
}

/** "Semaine du 19 octobre", "Octobre 2026", "T4 2026" or "2026". */
export function periodLabel(period: PeriodKey, from: string): string {
  const start = new Date(`${from}T00:00:00`);
  const year = start.getFullYear();
  switch (period) {
    case "week":
      return `Semaine du ${formatDay(from)}`;
    case "month": {
      const label = start.toLocaleDateString("fr-FR", {
        month: "long",
        year: "numeric",
      });
      return label.charAt(0).toUpperCase() + label.slice(1);
    }
    case "quarter":
      return `T${Math.floor(start.getMonth() / 3) + 1} ${year}`;
    case "year":
      return String(year);
  }
}

/** "2026-10-01" -> "1 octobre". */
export function formatDay(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
  });
}
