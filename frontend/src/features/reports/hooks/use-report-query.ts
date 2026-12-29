import { queryOptions, useQuery } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api-client";

export type ReportQueryResult<T> =
  { status: "loading" } | { status: "ready"; data: T } | { status: "error" };

/** Query string of a report endpoint: the same one, so the cache is found again. */
export function reportParams(from: string, to: string, target?: string) {
  const params = new URLSearchParams({ from, to });
  if (target) params.set("target", target);
  return params.toString();
}

/** One report endpoint for one query. Shared with the menu, which loads it ahead. */
export const reportQuery = <T>(
  path: string,
  query: string,
  isComplete: (data: T) => boolean,
) =>
  queryOptions({
    queryKey: ["reports", path, query] as const,
    queryFn: async () => {
      const response = await apiFetch(`${path}?${query}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as T;
      if (!isComplete(data)) throw new Error("Bad payload");
      return data;
    },
  });

/** Shared fetch for the report endpoints: same params, same cancellation, same states. */
export function useReportQuery<T>(
  path: string,
  from: string,
  to: string,
  target: string | undefined,
  enabled: boolean,
  isComplete: (data: T) => boolean,
): ReportQueryResult<T> {
  const query = reportParams(from, to, target);
  const result = useQuery({ ...reportQuery(path, query, isComplete), enabled });
  if (result.data !== undefined) return { status: "ready", data: result.data };
  if (result.isError) return { status: "error" };
  return { status: "loading" };
}
