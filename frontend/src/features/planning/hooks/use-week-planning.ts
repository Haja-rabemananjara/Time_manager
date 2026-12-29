import { queryOptions, useQuery } from "@tanstack/react-query";
import { useCallback } from "react";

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

/** Slots and absences of one week. Shared with the menu, which loads it ahead. */
export const weekPlanningQuery = (monday: Day, scope: PlanningScope) => {
  const [kind, id] = Object.entries(scope)[0];
  const from = monday;
  const to = addDays(monday, 6);
  return queryOptions({
    queryKey: ["planning", "week", from, kind, id] as const,
    queryFn: async () => {
      const params = { date_from: from, date_to: to, [kind]: id };
      const [slots, absences] = await Promise.all([
        fetchAll<Schedule>("/v1/schedules/", params),
        fetchAll<Absence>("/v1/absences/", params),
      ]);
      return { slots, absences };
    },
  });
};

/**
 * Slots and absences of the week starting on `monday`
 * (GET /api/v1/schedules/ and /api/v1/absences/).
 * One person or one team: a whole company does not fit in a page.
 * Null when there is nobody to read yet, and the week is then empty.
 */
export function useWeekPlanning(monday: Day, scope: PlanningScope | null) {
  // Another week or person shows the loading state until its answer arrives.
  // A reload of the same week keeps the current data on screen meanwhile.
  const query = useQuery({
    ...weekPlanningQuery(monday, scope ?? { user: "" }),
    enabled: scope !== null,
  });
  const { refetch } = query;
  const reload = useCallback(() => void refetch(), [refetch]);

  let state: State = { status: "loading" };
  if (!scope) state = NOBODY;
  else if (query.data) state = { status: "ready", ...query.data };
  else if (query.isError) state = { status: "error" };

  return { state, reload };
}
