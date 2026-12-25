import { useEffect, useState } from "react";

import { apiFetch } from "@/lib/api-client";

type Cached<T> = { query: string; data: T | null };

export type ReportQueryResult<T> =
  { status: "loading" } | { status: "ready"; data: T } | { status: "error" };

/** Shared fetch for the report endpoints: same params, same cancellation, same states. */
export function useReportQuery<T>(
  path: string,
  from: string,
  to: string,
  target: string | undefined,
  enabled: boolean,
  isComplete: (data: T) => boolean,
): ReportQueryResult<T> {
  const params = new URLSearchParams({ from, to });
  if (target) params.set("target", target);
  const query = params.toString();
  const [cached, setCached] = useState<Cached<T> | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    apiFetch(`${path}?${query}`)
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = (await response.json()) as T;
        if (!isComplete(data)) throw new Error("Bad payload");
        return data;
      })
      .then((data) => !cancelled && setCached({ query, data }))
      .catch(() => !cancelled && setCached({ query, data: null }));
    return () => {
      cancelled = true;
    };
  }, [path, query, enabled, isComplete]);

  if (cached?.query !== query) return { status: "loading" };
  return cached.data
    ? { status: "ready", data: cached.data }
    : { status: "error" };
}
