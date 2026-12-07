import type { OpenClock } from "@/features/dashboard/hooks/use-clock";
import type { Range } from "@/features/manager/insights";
import { fetchAll } from "@/features/planning/api";
import { apiFetch } from "@/lib/api-client";

/** GET /v1/clocks/me/summary: finished clocks only, hours are decimal. */
export type ClockSummary = {
  total_hours: number;
  days: { date: string; hours: number }[];
};

/** The API takes instants: from the first midnight to the one after the last day. */
export function rangeBounds({ from, to }: Range) {
  const end = new Date(`${to}T00:00:00`);
  end.setDate(end.getDate() + 1);
  return {
    date_from: new Date(`${from}T00:00:00`).toISOString(),
    date_to: end.toISOString(),
  };
}

export const getMyClocks = (range: Range) =>
  fetchAll<OpenClock>("/v1/clocks/me", rangeBounds(range));

export async function getMySummary(range: Range): Promise<ClockSummary> {
  const query = new URLSearchParams(rangeBounds(range));
  const response = await apiFetch(`/v1/clocks/me/summary?${query}`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as ClockSummary;
}
