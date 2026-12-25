import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { TokenClaims } from "@/features/auth/jwt";

import * as api from "./api";

/**
 * Every key starts with "manager" and carries the period, so changing the
 * period fetches fresh numbers and `invalidateQueries(["manager"])` reloads all.
 */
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
    queryKey: managerKeys.teams,
    queryFn: api.getTeams,
    enabled: canPickTeam(user?.role),
    select: (teams) =>
      user?.role === "admin"
        ? teams
        : teams.filter((team) => team.manager?.id === user?.user_id),
  });
}

export const useTeamReport = (
  teamId: string | undefined,
  from: string,
  to: string,
) =>
  useQuery({
    queryKey: managerKeys.teamReport(teamId ?? "", from, to),
    queryFn: () => api.getTeamReport(teamId as string, from, to),
    enabled: Boolean(teamId),
  });

export const useTeamKpis = (
  teamId: string | undefined,
  from: string,
  to: string,
) =>
  useQuery({
    queryKey: managerKeys.teamKpis(teamId ?? "", from, to),
    queryFn: () => api.getTeamKpis(teamId as string, from, to),
    enabled: Boolean(teamId),
  });

/** What the manager should look at. The server decides, the page displays. */
export const useAlerts = (
  teamId: string | undefined,
  from: string,
  to: string,
) =>
  useQuery({
    queryKey: managerKeys.alerts(teamId ?? "", from, to),
    queryFn: () => api.getAlerts(teamId as string, from, to),
    enabled: Boolean(teamId),
  });

export const useSchedules = (from: string, to: string) =>
  useQuery({
    queryKey: managerKeys.schedules(from, to),
    queryFn: () => api.getSchedules(from, to),
  });

export const useAbsences = (from: string, to: string) =>
  useQuery({
    queryKey: managerKeys.absences(from, to),
    queryFn: () => api.getAbsences(from, to),
  });

export const useContracts = () =>
  useQuery({ queryKey: managerKeys.contracts, queryFn: api.getContracts });

export const usePendingRemote = (from: string, to: string) =>
  useQuery({
    queryKey: managerKeys.pendingRemote(from, to),
    queryFn: () => api.getPendingRemote(from, to),
  });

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
  useQuery({
    queryKey: [...managerKeys.all, "anomalies", teamId],
    queryFn: () => api.getAnomalies(teamId),
  });
