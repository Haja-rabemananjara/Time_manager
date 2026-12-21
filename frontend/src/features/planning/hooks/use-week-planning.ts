import { useCallback, useEffect, useState } from "react";

import { addDays, type Day } from "@/lib/day";

import { fetchAll } from "../api";
import type { Absence, Schedule } from "../types";

type Loaded =
  | { status: "error" }
  | { status: "ready"; slots: Schedule[]; absences: Absence[] };

type State = { status: "loading" } | Loaded;

/** Whose week it is. */
export type PlanningScope = { user: string } | { team: string };

const NOBODY: Loaded = { status: "ready", slots: [], absences: [] };

/**
 * Slots and absences of the week starting on `monday`
 * (GET /api/v1/schedules/ and /api/v1/absences/).
 * One person or one team: a whole company does not fit in a page.
 * Null when there is nobody to read yet, and the week is then empty.
 */
export function useWeekPlanning(monday: Day, scope: PlanningScope | null) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{
    week: string;
    key: string;
    value: Loaded;
  } | null>(null);
  const from = monday;
  const to = addDays(monday, 6);
  // Another week or person shows the loading state until its answer arrives.
  // A reload of the same week keeps the current data on screen meanwhile.
  const [kind, id] = scope ? Object.entries(scope)[0] : [];
  const week = `${from}|${to}|${kind}:${id}`;
  const key = `${week}|${version}`;

  useEffect(() => {
    if (!kind || !id) return;
    let cancelled = false;
    const params = { date_from: from, date_to: to, [kind]: id };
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
  }, [from, to, kind, id, week, key]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);
  const state: State = !scope
    ? NOBODY
    : result?.key === key ||
        (result?.week === week && result.value.status === "ready")
      ? result.value
      : { status: "loading" };

  return { state, reload };
}
