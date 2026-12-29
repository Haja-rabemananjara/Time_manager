import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import type { TokenClaims } from "@/features/auth/jwt";

import * as api from "./api";

/**
 * Every key starts with "manager" and carries the period, so changing the
 * period fetches fresh numbers and `invalidateQueries(["manager"])` reloads all.
 */
/** How far ahead the dashboard reads plannings, absences and requests. */
export const HORIZON_DAYS = 30;

export const managerKeys = {
  all: ["manager"] as const,
  teams: ["manager", "teams"] as const,
  teamReport: (teamId: string, from: string, to: string) =>
    ["manager", "team-report", teamId, from, to] as const,
  teamKpis: (teamId: string, from: string, to: string) =>
    ["manager", "team-kpis", teamId, from, to] as const,
  alerts: (teamId: string, from: string, to: string) =>
    ["manager", "alerts", teamId, from, to] as const,
  schedules: (from: string, to: string) =>
    ["manager", "schedules", from, to] as const,
  absences: (from: string, to: string) =>
    ["manager", "absences", from, to] as const,
  contracts: ["manager", "contracts"] as const,
  pendingRemote: (from: string, to: string) =>
    ["manager", "pending-remote", from, to] as const,
};

/** Only these two roles have teams to report on. */
export const canPickTeam = (role?: string) =>
  role === "manager" || role === "admin";

/** Teams the user manages (all of them for an admin). */
export function useManagedTeams(user: TokenClaims | null) {
  return useQuery({
    ...teamsQuery(),
    enabled: canPickTeam(user?.role),
    select: (teams) =>
      user?.role === "admin"
        ? teams
        : teams.filter((team) => team.manager?.id === user?.user_id),
  });
}

export const teamsQuery = () =>
  queryOptions({ queryKey: managerKeys.teams, queryFn: api.getTeams });

export const teamReportQuery = (teamId: string, from: string, to: string) =>
  queryOptions({
    queryKey: managerKeys.teamReport(teamId, from, to),
    queryFn: () => api.getTeamReport(teamId, from, to),
  });

export const teamKpisQuery = (teamId: string, from: string, to: string) =>
  queryOptions({
    queryKey: managerKeys.teamKpis(teamId, from, to),
    queryFn: () => api.getTeamKpis(teamId, from, to),
  });

export const alertsQuery = (teamId: string, from: string, to: string) =>
  queryOptions({
    queryKey: managerKeys.alerts(teamId, from, to),
    queryFn: () => api.getAlerts(teamId, from, to),
  });

export const schedulesQuery = (from: string, to: string) =>
  queryOptions({
    queryKey: managerKeys.schedules(from, to),
    queryFn: () => api.getSchedules(from, to),
  });

export const absencesQuery = (from: string, to: string) =>
  queryOptions({
    queryKey: managerKeys.absences(from, to),
    queryFn: () => api.getAbsences(from, to),
  });

export const contractsQuery = () =>
  queryOptions({ queryKey: managerKeys.contracts, queryFn: api.getContracts });

export const pendingRemoteQuery = (from: string, to: string) =>
  queryOptions({
    queryKey: managerKeys.pendingRemote(from, to),
    queryFn: () => api.getPendingRemote(from, to),
  });

export const anomaliesQuery = (teamId: string) =>
  queryOptions({
    queryKey: [...managerKeys.all, "anomalies", teamId],
    queryFn: () => api.getAnomalies(teamId),
  });

export const useTeamReport = (
  teamId: string | undefined,
  from: string,
  to: string,
) =>
  useQuery({
    ...teamReportQuery(teamId ?? "", from, to),
    enabled: Boolean(teamId),
  });

export const useTeamKpis = (
  teamId: string | undefined,
  from: string,
  to: string,
) =>
  useQuery({
    ...teamKpisQuery(teamId ?? "", from, to),
    enabled: Boolean(teamId),
  });

/** What the manager should look at. The server decides, the page displays. */
export const useAlerts = (
  teamId: string | undefined,
  from: string,
  to: string,
) =>
  useQuery({
    ...alertsQuery(teamId ?? "", from, to),
    enabled: Boolean(teamId),
  });

export const useSchedules = (from: string, to: string) =>
  useQuery(schedulesQuery(from, to));

export const useAbsences = (from: string, to: string) =>
  useQuery(absencesQuery(from, to));

export const useContracts = () => useQuery(contractsQuery());

export const usePendingRemote = (from: string, to: string) =>
  useQuery(pendingRemoteQuery(from, to));

/** Approves or rejects a request, then reloads the whole dashboard. */
export function useDecideRemote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.decideRemote,
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: managerKeys.all }),
  });
}

/** Anomalies of the last working day. The server picks the day. */
export const useAnomalies = (teamId: string) =>
  useQuery(anomaliesQuery(teamId));
