import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";

import { clockKeys, useMyClocks, useMySummary } from "@/features/clocks/hooks";
import type { ArrivalsReport } from "@/features/reports/hooks/use-arrivals";
import type { GlobalReport } from "@/features/reports/types";
import { apiFetch } from "@/lib/api-client";
import { addDays, startOfMonth, startOfWeek, type Day } from "@/lib/day";

import {
  monthFigures,
  recentEvents,
  toMinutes,
  weekHours,
} from "../dashboard-data";

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as T;
}

/** Figures of the signed-in person since the first of the month. */
async function getMonthFigures(today: Day) {
  const query = new URLSearchParams({ from: startOfMonth(today), to: today });
  const [report, arrivals] = await Promise.all([
    getJson<GlobalReport>(`/v1/reports/global/?${query}`),
    getJson<ArrivalsReport>(`/v1/reports/arrivals/?${query}`),
  ]);
  return monthFigures(report, arrivals);
}

/** Month figures of the home page. Shared with the menu, which loads it ahead. */
export const monthFiguresQuery = (today: Day) =>
  queryOptions({
    // Under the clocks' key: a clock in or out refreshes these figures too.
    queryKey: [...clockKeys.all, "figures", today],
    queryFn: () => getMonthFigures(today),
  });

/** The week and the last seven days the home page reads. */
export const homeRanges = (today: Day) => {
  const monday = startOfWeek(today);
  return {
    week: { from: monday, to: addDays(monday, 6) },
    // Seven days: further back, a weekday alone would not say which week.
    recent: { from: addDays(today, -6), to: today },
  };
};

/** Everything the home page shows besides the clock card. Undefined while loading. */
export function useDashboard(today: Day) {
  const queryClient = useQueryClient();
  const ranges = homeRanges(today);
  const summary = useMySummary(ranges.week);
  const clocks = useMyClocks(ranges.recent);
  const figures = useQuery(monthFiguresQuery(today));

  const week = summary.data && weekHours(today, summary.data);
  const day = summary.data?.days.find(({ date }) => date === today);
  return {
    failed: summary.isError || clocks.isError || figures.isError,
    todayMinutes: toMinutes(day?.hours ?? 0),
    weekMinutes: summary.data && toMinutes(summary.data.total_hours),
    week,
    history: clocks.data && recentEvents(clocks.data),
    figures: figures.data,
    reload: () => queryClient.invalidateQueries({ queryKey: clockKeys.all }),
  };
}
