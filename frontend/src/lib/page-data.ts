import type { QueryClient } from "@tanstack/react-query";

import { meQuery } from "@/features/account/hooks/use-me";
import { getCurrentUser } from "@/features/auth/token-storage";
import {
  clocksToFixQuery,
  mySummaryQuery,
  myClocksQuery,
} from "@/features/clocks/hooks";
import { pendingCorrectionsQuery } from "@/features/corrections/hooks";
import { currentClockQuery } from "@/features/dashboard/hooks/use-clock";
import {
  homeRanges,
  monthFiguresQuery,
} from "@/features/dashboard/hooks/use-dashboard";
import {
  HORIZON_DAYS,
  absencesQuery,
  alertsQuery,
  anomaliesQuery,
  contractsQuery,
  pendingRemoteQuery,
  schedulesQuery,
  teamKpisQuery,
  teamReportQuery,
  teamsQuery,
} from "@/features/manager/hooks";
import { monthRange, weekRange } from "@/features/manager/insights";
import { weekPlanningQuery } from "@/features/planning/hooks/use-week-planning";
import { arrivalsQuery } from "@/features/reports/hooks/use-arrivals";
import {
  globalReportParams,
  globalReportQuery,
} from "@/features/reports/hooks/use-global-report";
import { reportParams } from "@/features/reports/hooks/use-report-query";
import { addDays, startOfWeek, today as dayOf } from "@/lib/day";
import { queryClient as appClient } from "@/lib/query-client";

/** Data loaded ahead stays fresh this long: hovering twice reads once. */
const FRESH = 30_000;

type Prefetch = (
  client: QueryClient,
  day: string,
  userId: string,
) => Promise<unknown>;

/** What each page reads first, with the same queries as the page itself. */
const PREFETCH: Record<string, Prefetch> = {
  "/accueil": (client, day) => {
    const ranges = homeRanges(day);
    return Promise.all([
      client.prefetchQuery({ ...currentClockQuery(), staleTime: FRESH }),
      client.prefetchQuery({ ...meQuery(), staleTime: FRESH }),
      client.prefetchQuery({
        ...mySummaryQuery(ranges.week),
        staleTime: FRESH,
      }),
      client.prefetchQuery({
        ...myClocksQuery(ranges.recent),
        staleTime: FRESH,
      }),
      client.prefetchQuery({ ...monthFiguresQuery(day), staleTime: FRESH }),
      client.prefetchQuery({ ...clocksToFixQuery(), staleTime: FRESH }),
      client.prefetchQuery({
        ...pendingCorrectionsQuery("mine"),
        staleTime: FRESH,
      }),
    ]);
  },
  "/pointages": (client, day) => {
    const range = monthRange(day);
    return Promise.all([
      client.prefetchQuery({ ...currentClockQuery(), staleTime: FRESH }),
      client.prefetchQuery({
        ...mySummaryQuery({ from: day, to: day }),
        staleTime: FRESH,
      }),
      client.prefetchQuery({
        ...globalReportQuery(globalReportParams(range.from, range.to)),
        staleTime: FRESH,
      }),
      client.prefetchQuery({
        ...arrivalsQuery(reportParams(range.from, range.to)),
        staleTime: FRESH,
      }),
      client.prefetchQuery({ ...myClocksQuery(range), staleTime: FRESH }),
      client.prefetchQuery({ ...mySummaryQuery(range), staleTime: FRESH }),
      client.prefetchQuery({
        ...pendingCorrectionsQuery("mine"),
        staleTime: FRESH,
      }),
    ]);
  },
  // The page opens on the viewer's own week.
  "/planning": (client, day, userId) =>
    client.prefetchQuery({
      ...weekPlanningQuery(startOfWeek(day), { user: userId }),
      staleTime: FRESH,
    }),
  "/manager": async (client, day, userId) => {
    const horizon = addDays(day, HORIZON_DAYS);
    const lastWeek = weekRange(day, -1);
    const independent = Promise.all([
      client.prefetchQuery({
        ...schedulesQuery(day, horizon),
        staleTime: FRESH,
      }),
      client.prefetchQuery({
        ...absencesQuery(day, horizon),
        staleTime: FRESH,
      }),
      client.prefetchQuery({
        ...pendingRemoteQuery(day, horizon),
        staleTime: FRESH,
      }),
      client.prefetchQuery({ ...contractsQuery(), staleTime: FRESH }),
      client.prefetchQuery({
        ...pendingCorrectionsQuery("team"),
        staleTime: FRESH,
      }),
    ]);
    // The page opens on the first team the person manages (any team for an admin).
    const teams = await client.fetchQuery({
      ...teamsQuery(),
      staleTime: FRESH,
    });
    const team =
      getCurrentUser()?.role === "admin"
        ? teams[0]
        : teams.find((item) => item.manager?.id === userId);
    if (team) {
      await Promise.all([
        client.prefetchQuery({
          ...teamReportQuery(team.id, day, day),
          staleTime: FRESH,
        }),
        client.prefetchQuery({
          ...teamReportQuery(team.id, lastWeek.from, lastWeek.to),
          staleTime: FRESH,
        }),
        client.prefetchQuery({
          ...teamKpisQuery(team.id, lastWeek.from, lastWeek.to),
          staleTime: FRESH,
        }),
        client.prefetchQuery({
          ...alertsQuery(team.id, lastWeek.from, lastWeek.to),
          staleTime: FRESH,
        }),
        client.prefetchQuery({ ...anomaliesQuery(team.id), staleTime: FRESH }),
      ]);
    }
    return independent;
  },
};

/** Fills the cache with what a page shows first. Pages not listed load their data themselves. */
export function prefetchPageData(
  path: string,
  client: QueryClient = appClient,
) {
  const userId = getCurrentUser()?.user_id;
  const prefetch = PREFETCH[path];
  if (!prefetch || !userId) return Promise.resolve();
  return prefetch(client, dayOf(), userId);
}
