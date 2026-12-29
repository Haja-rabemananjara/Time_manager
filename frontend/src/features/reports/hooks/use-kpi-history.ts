import type { KpiHistory } from "../api";

import { useReportQuery } from "./use-report-query";

const hasMonths = (history: KpiHistory) => Array.isArray(history.months);

/** KPIs month by month; `enabled` waits until the view is opened. */
export function useKpiHistory(
  from: string,
  to: string,
  target: string | undefined,
  enabled: boolean,
) {
  const result = useReportQuery<KpiHistory>(
    "/v1/reports/history/",
    from,
    to,
    target,
    enabled,
    hasMonths,
  );
  return result.status === "ready"
    ? { status: "ready" as const, history: result.data }
    : result;
}
