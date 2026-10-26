import { useEffect, useState } from "react";

import { apiFetch } from "@/lib/api-client";

/** GET /v1/reports/arrivals/: first arrivals by gap to the planned start. */
export type ArrivalsReport = {
  tolerance: number;
  total: number;
  late: number;
  buckets: { offset: number; count: number }[];
};

type Result = { query: string; report: ArrivalsReport | null };

/** Arrivals of a team or a person; `enabled` skips the call for employees. */
export function useArrivals(
  from: string,
  to: string,
  target: string | undefined,
  enabled: boolean,
) {
  const params = new URLSearchParams({ from, to });
  if (target) params.set("target", target);
  const query = params.toString();
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    apiFetch(`/v1/reports/arrivals/?${query}`)
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const report = (await response.json()) as ArrivalsReport;
        if (!Array.isArray(report.buckets)) throw new Error("Bad payload");
        return report;
      })
      .then((report) => !cancelled && setResult({ query, report }))
      .catch(() => !cancelled && setResult({ query, report: null }));
    return () => {
      cancelled = true;
    };
  }, [query, enabled]);

  if (result?.query !== query) return { status: "loading" as const };
  return result.report
    ? { status: "ready" as const, report: result.report }
    : { status: "error" as const };
}
