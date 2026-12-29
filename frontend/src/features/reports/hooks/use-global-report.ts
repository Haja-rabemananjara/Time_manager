import { queryOptions, useQuery } from "@tanstack/react-query";
import { useCallback } from "react";

import { apiFetch } from "@/lib/api-client";

import type { CompareKey } from "../period";
import type { GlobalReport } from "../types";

export type GlobalReportState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; report: GlobalReport };

/** The report for a query string. Shared with the menu, which loads it ahead. */
export const globalReportQuery = (query: string) =>
  queryOptions({
    queryKey: ["reports", "global", query] as const,
    queryFn: async () => {
      const response = await apiFetch(`/v1/reports/global/?${query}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return (await response.json()) as GlobalReport;
    },
  });

/** Query string of a report: the same one, so the cache is found again. */
export function globalReportParams(
  from: string,
  to: string,
  target?: string,
  compare: CompareKey = "previous",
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
  return params.toString();
}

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
  const query = globalReportParams(from, to, target, compare, compareRange);
  const result = useQuery({ ...globalReportQuery(query), enabled });

  const { refetch } = result;
  const reload = useCallback(() => void refetch(), [refetch]);

  let state: GlobalReportState = { status: "loading" };
  if (result.data) state = { status: "ready", report: result.data };
  else if (result.isError) state = { status: "error" };

  return { state, reload };
}
