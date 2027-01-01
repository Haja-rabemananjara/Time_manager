import type { OpenClock } from "@/features/dashboard/hooks/use-clock";
import type { Range } from "@/features/manager/insights";
import { fetchAll } from "@/features/planning/api";
import { apiFetch } from "@/lib/api-client";
import { addDays, instantAt } from "@/lib/day";

/** GET /v1/clocks/me/summary: finished clocks only, hours are decimal. */
export type ClockSummary = {
  total_hours: number;
  days: { date: string; hours: number }[];
};

/**
 * The API takes instants: from the first midnight in Paris to the one after
 * the last day, whatever the zone of the browser.
 */
export function rangeBounds({ from, to }: Range) {
  return {
    date_from: instantAt(from),
    date_to: instantAt(addDays(to, 1)),
  };
}

export const getMyClocks = (range: Range) =>
  fetchAll<OpenClock>("/v1/clocks/me", rangeBounds(range));

/** Forgotten departures, newest first: the person still has to declare them. */
export const getClocksToFix = () => fetchAll<OpenClock>("/v1/clocks/me/review");

export async function getMySummary(range: Range): Promise<ClockSummary> {
  const query = new URLSearchParams(rangeBounds(range));
  const response = await apiFetch(`/v1/clocks/me/summary?${query}`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as ClockSummary;
}
