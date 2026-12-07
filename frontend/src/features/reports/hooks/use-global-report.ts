import { useCallback, useEffect, useState } from "react";

import { apiFetch } from "@/lib/api-client";

import type { CompareKey } from "../period";
import type { GlobalReport } from "../types";

export type GlobalReportState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; report: GlobalReport };

type Result = { query: string; version: number; report: GlobalReport | null };

/**
 * Global report for a period; `target` is `team:<id>` or `user:<id>`, self by default.
 * `enabled` holds the call back, for a scope that is not known yet.
 */
export function useGlobalReport(
  from: string,
  to: string,
  target?: string,
  enabled = true,
  compare: CompareKey = "previous",
  /** The period chosen for a custom comparison. */
  compareRange?: { from: string; to: string },
) {
  const params = new URLSearchParams({ from, to });
  if (target) params.set("target", target);
  // "previous" is the API default: the URL stays the same as before.
  if (compare !== "previous") params.set("compare", compare);
  if (compare === "custom" && compareRange) {
    params.set("compare_from", compareRange.from);
    params.set("compare_to", compareRange.to);
  }
  const query = params.toString();

  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    apiFetch(`/v1/reports/global/?${query}`)
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return (await response.json()) as GlobalReport;
      })
      .then((report) => {
        if (!cancelled) setResult({ query, version, report });
      })
      .catch(() => {
        if (!cancelled) setResult({ query, version, report: null });
      });
    return () => {
      cancelled = true;
    };
  }, [query, version, enabled]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);

  const isCurrent = result?.query === query && result.version === version;
  let state: GlobalReportState = { status: "loading" };
  if (isCurrent) {
    state = result.report
      ? { status: "ready", report: result.report }
      : { status: "error" };
  }

  return { state, reload };
}
