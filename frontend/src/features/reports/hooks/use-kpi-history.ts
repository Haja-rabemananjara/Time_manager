import { useEffect, useState } from "react";

import { apiFetch } from "@/lib/api-client";

import type { KpiHistory } from "../api";

type Result = { query: string; history: KpiHistory | null };

/** KPIs month by month; `enabled` waits until the view is opened. */
export function useKpiHistory(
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
    apiFetch(`/v1/reports/history/?${query}`)
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const history = (await response.json()) as KpiHistory;
        if (!Array.isArray(history.months)) throw new Error("Bad payload");
        return history;
      })
      .then((history) => !cancelled && setResult({ query, history }))
      .catch(() => !cancelled && setResult({ query, history: null }));
    return () => {
      cancelled = true;
    };
  }, [query, enabled]);

  if (result?.query !== query) return { status: "loading" as const };
  return result.history
    ? { status: "ready" as const, history: result.history }
    : { status: "error" as const };
}
