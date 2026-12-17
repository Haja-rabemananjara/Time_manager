import { useCallback, useEffect, useState } from "react";

import { apiFetch } from "@/lib/api-client";

export type WorkMode = "office" | "remote";

export type OpenClock = {
  id: string;
  clock_in: string;
  clock_out: string | null;
  work_mode: WorkMode;
  status: string;
};

type State =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; openClock: OpenClock | null };

/** Current clock state + the clock in / out actions. */
export function useClock() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [pending, setPending] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    apiFetch("/v1/clocks/me/current")
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const text = await response.text();
        const openClock = (text ? JSON.parse(text) : null) as OpenClock | null;
        if (!cancelled) setState({ status: "ready", openClock });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [version]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);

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
      reload();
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
