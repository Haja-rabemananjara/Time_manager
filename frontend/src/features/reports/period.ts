import { toDateKey } from "@/features/dashboard/format";

export type PeriodKey = "week" | "month" | "quarter" | "year";

export const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: "week", label: "Semaine" },
  { key: "month", label: "Mois" },
  { key: "quarter", label: "Trimestre" },
  { key: "year", label: "Année" },
];

/** Current period up to `today`, bounds included, as ISO dates. */
export function periodRange(
  period: PeriodKey,
  today: Date = new Date(),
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
  return { from: toDateKey(start), to: toDateKey(today) };
}

/** "2026-10-01" -> "1 octobre". */
export function formatDay(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
  });
}
