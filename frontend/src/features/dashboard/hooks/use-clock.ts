import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";

import { apiFetch } from "@/lib/api-client";

export type WorkMode = "office" | "remote";

export type OpenClock = {
  id: string;
  clock_in: string;
  clock_out: string | null;
  work_mode: WorkMode;
  status: string;
  /** Only when clocking in: a leave or an absence is recorded today. */
  day_off?: boolean;
};

type State =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; openClock: OpenClock | null };

/** The open clock, or null. Shared with the menu, which loads it ahead. */
export const currentClockQuery = () =>
  queryOptions({
    queryKey: ["clock", "current"] as const,
    queryFn: async (): Promise<OpenClock | null> => {
      const response = await apiFetch("/v1/clocks/me/current");
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();
      return (text ? JSON.parse(text) : null) as OpenClock | null;
    },
  });

/** Current clock state + the clock in / out actions. */
export function useClock() {
  const queryClient = useQueryClient();
  const current = useQuery(currentClockQuery());
  const [pending, setPending] = useState(false);

  let state: State = { status: "loading" };
  if (current.isError && current.data === undefined)
    state = { status: "error" };
  else if (current.data !== undefined) {
    state = { status: "ready", openClock: current.data };
  }

  const reload = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ["clock", "current"] }),
    [queryClient],
  );

  /** Resolves with the saved clock, for the confirmation. */
  async function post(path: string, body?: unknown): Promise<OpenClock> {
    setPending(true);
    try {
      const response = await apiFetch(path, {
        method: "POST",
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const clock = (await response.json()) as OpenClock;
      void reload();
      return clock;
    } finally {
      setPending(false);
    }
  }

  return {
    state,
    pending,
    reload,
    clockIn: (workMode: WorkMode) =>
      post("/v1/clocks/in", { work_mode: workMode }),
    clockOut: () => post("/v1/clocks/out"),
  };
}
