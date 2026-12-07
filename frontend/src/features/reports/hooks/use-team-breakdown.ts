import { useCallback, useEffect, useState } from "react";

import { getSchedules } from "@/features/manager/api";
import { POLE_LABELS } from "@/features/users/types";

import * as api from "../api";
import type { Breakdown, Direction } from "../breakdown";
import type { ReportTeam } from "./use-report-teams";

export type BreakdownState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; data: Breakdown };

type Result = { key: string; data: Breakdown | null };

/** Team reports, weekly hours of each member, contracts, absences and slots for a period. */
export function useTeamBreakdown(
  teams: ReportTeam[],
  from: string,
  to: string,
) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const key = `${teams.map((team) => team.id).join(",")}|${from}|${to}|${version}`;

  useEffect(() => {
    let cancelled = false;
    async function load(): Promise<Breakdown> {
      if (teams.length === 0) {
        return {
          reports: [],
          contracts: [],
          absences: [],
          schedules: [],
          directions: {},
        };
      }
      const reports = await Promise.all(
        teams.map((team) => api.getTeamReport(team.id, from, to)),
      );
      const [contracts, absences, schedules] = await Promise.all([
        api.getContracts(),
        api.getAbsences(from, to),
        getSchedules(from, to),
      ]);
      const directions: Record<string, Direction> = {};
      for (const report of reports) {
        for (const { user } of report.per_member) {
          if (user.pole) {
            directions[user.id] = {
              id: user.pole,
              name: POLE_LABELS[user.pole],
            };
          }
        }
      }
      return { reports, contracts, absences, schedules, directions };
    }
    load()
      .then((data) => !cancelled && setResult({ key, data }))
      .catch(() => !cancelled && setResult({ key, data: null }));
    return () => {
      cancelled = true;
    };
    // `key` already covers the teams, the period and reloads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);

  let state: BreakdownState = { status: "loading" };
  if (result?.key === key) {
    state = result.data
      ? { status: "ready", data: result.data }
      : { status: "error" };
  }
  return { state, reload };
}
