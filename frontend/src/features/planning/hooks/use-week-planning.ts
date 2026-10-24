import { useCallback, useEffect, useState } from "react";

import { toDateKey } from "@/features/dashboard/format";

import { fetchAll } from "../api";
import type { Absence, Schedule } from "../types";
import { addDays } from "../week";

type Loaded =
  | { status: "error" }
  | { status: "ready"; slots: Schedule[]; absences: Absence[] };

type State = { status: "loading" } | Loaded;

/**
 * Slots and absences of the week starting on `monday`
 * (GET /api/v1/schedules/ and /api/v1/absences/).
 * With `userId`, only that person; otherwise everyone the viewer may see.
 */
export function useWeekPlanning(monday: Date, userId?: string) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{
    week: string;
    key: string;
    value: Loaded;
  } | null>(null);
  const from = toDateKey(monday);
  const to = toDateKey(addDays(monday, 6));
  // Another week or person shows the loading state until its answer arrives.
  // A reload of the same week keeps the current data on screen meanwhile.
  const week = `${from}|${to}|${userId ?? ""}`;
  const key = `${week}|${version}`;

  useEffect(() => {
    let cancelled = false;
    const params: Record<string, string> = { date_from: from, date_to: to };
    if (userId) params.user = userId;
    Promise.all([
      fetchAll<Schedule>("/v1/schedules/", params),
      fetchAll<Absence>("/v1/absences/", params),
    ])
      .then(([slots, absences]) => {
        if (!cancelled) {
          setResult({
            week,
            key,
            value: { status: "ready", slots, absences },
          });
        }
      })
      .catch(() => {
        if (!cancelled) setResult({ week, key, value: { status: "error" } });
      });
    return () => {
      cancelled = true;
    };
  }, [from, to, userId, week, key]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);
  const state: State =
    result?.key === key ||
    (result?.week === week && result.value.status === "ready")
      ? result.value
      : { status: "loading" };

  return { state, reload };
}
