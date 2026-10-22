import { fetchAll } from "@/features/planning/api";
import type { Absence, PlannedUser, Schedule } from "@/features/planning/types";
import type { GlobalReport } from "@/features/reports/types";
import { apiFetch } from "@/lib/api-client";

/** A team as returned by GET /v1/teams/. */
export type ManagedTeam = {
  id: string;
  name: string;
  manager: { id: string } | null;
  member_count: number;
};

/** One member of GET /v1/reports/team/{id}/. Hours are decimal. */
export type MemberStats = {
  user: PlannedUser;
  total_hours: number;
  daily_avg: number;
  weekly_avg: number;
};

/** GET /v1/reports/team/{id}/?from=&to= */
export type TeamReport = {
  team: { id: string; name: string };
  date_from: string;
  date_to: string;
  daily_avg: number;
  weekly_avg: number;
  per_member: MemberStats[];
};

/** A work contract as returned by GET /v1/contracts/. */
export type Contract = {
  id: string;
  user: PlannedUser;
  weekly_hours: string;
  start_date: string;
  end_date: string | null;
};

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as T;
}

const period = (from: string, to: string, extra: Record<string, string> = {}) =>
  new URLSearchParams({ from, to, ...extra }).toString();

export const getTeams = () => fetchAll<ManagedTeam>("/v1/teams/");

export const getTeamReport = (teamId: string, from: string, to: string) =>
  getJson<TeamReport>(`/v1/reports/team/${teamId}/?${period(from, to)}`);

export const getTeamKpis = (teamId: string, from: string, to: string) =>
  getJson<GlobalReport>(
    `/v1/reports/global/?${period(from, to, { target: `team:${teamId}` })}`,
  );

export const getSchedules = (from: string, to: string) =>
  fetchAll<Schedule>("/v1/schedules/", { date_from: from, date_to: to });

export const getAbsences = (from: string, to: string) =>
  fetchAll<Absence>("/v1/absences/", { date_from: from, date_to: to });

export const getContracts = () => fetchAll<Contract>("/v1/contracts/");
