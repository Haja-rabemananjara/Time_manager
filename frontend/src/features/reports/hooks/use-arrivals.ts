import { reportQuery, useReportQuery } from "./use-report-query";

/** GET /v1/reports/arrivals/: first arrivals by gap to the planned start. */
export type ArrivalsReport = {
  tolerance: number;
  total: number;
  late: number;
  buckets: { offset: number; count: number }[];
};

const hasBuckets = (report: ArrivalsReport) => Array.isArray(report.buckets);

/** Arrivals for a query string. Shared with the menu, which loads it ahead. */
export const arrivalsQuery = (query: string) =>
  reportQuery<ArrivalsReport>("/v1/reports/arrivals/", query, hasBuckets);

/** Arrivals of a team or a person; `enabled` skips the call for employees. */
export function useArrivals(
  from: string,
  to: string,
  target: string | undefined,
  enabled: boolean,
) {
  const result = useReportQuery<ArrivalsReport>(
    "/v1/reports/arrivals/",
    from,
    to,
    target,
    enabled,
    hasBuckets,
  );
  return result.status === "ready"
    ? { status: "ready" as const, report: result.data }
    : result;
}
