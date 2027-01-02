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
  late_count: number;
  due_hours: number | null;
  gap_hours: number | null;
};

/** One line of GET /v1/reports/alerts/. The server writes the wording. */
export type Alert = {
  kind: string;
  severity: "danger" | "warning" | "info";
  user: PlannedUser;
  title: string;
  detail: string;
  period_start: string;
  period_end: string;
  measured: number | null;
  limit: number | null;
};

export type AlertsReport = {
  target: string;
  date_from: string;
  date_to: string;
  alerts: Alert[];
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

/** How the reports name a whole team, spelled in one place. */
const teamTarget = (teamId: string) => ({ target: `team:${teamId}` });

export const getTeams = () => fetchAll<ManagedTeam>("/v1/teams/");

export const getTeamReport = (teamId: string, from: string, to: string) =>
  getJson<TeamReport>(`/v1/reports/team/${teamId}/?${period(from, to)}`);

export const getTeamKpis = (teamId: string, from: string, to: string) =>
  getJson<GlobalReport>(
    `/v1/reports/global/?${period(from, to, teamTarget(teamId))}`,
  );

export const getAlerts = (teamId: string, from: string, to: string) =>
  getJson<AlertsReport>(
    `/v1/reports/alerts/?${period(from, to, teamTarget(teamId))}`,
  );

export const getSchedules = (from: string, to: string) =>
  fetchAll<Schedule>("/v1/schedules/", { date_from: from, date_to: to });

export const getAbsences = (from: string, to: string) =>
  fetchAll<Absence>("/v1/absences/", { date_from: from, date_to: to });

export const getContracts = () => fetchAll<Contract>("/v1/contracts/");

/**
 * Remote-work requests still waiting for an answer, over a date window.
 *
 * Without the window this read every pending request of the company since
 * the first one, then threw most of them away in the browser.
 */
export const getPendingRemote = (from: string, to: string) =>
  fetchAll<Schedule>("/v1/schedules/", {
    remote_status: "pending",
    date_from: from,
    date_to: to,
  });

/** Error whose message comes from the API and can be shown as it is. */
export class DecisionError extends Error {}

/** PATCH /v1/schedules/{id}/remote/: approve or reject a remote-work request. */
export async function decideRemote({
  id,
  status,
}: {
  id: string;
  status: "approved" | "rejected";
}): Promise<Schedule> {
  const response = await apiFetch(`/v1/schedules/${id}/remote/`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new DecisionError(
      body.error?.message ??
        body.detail ??
        "La décision n'a pas pu être enregistrée. Réessayez.",
    );
  }
  return (await response.json()) as Schedule;
}

/** One line of GET /v1/reports/team/{id}/anomalies/. */
export type Anomaly = {
  kind: "missing_clock_out" | "late_arrival" | "long_day";
  user: PlannedUser;
  detail: string;
};

/** A forgotten departure the person has not declared yet. */
export type UndeclaredDeparture = {
  id: string;
  user: PlannedUser;
  clock_in: string;
};

export type AnomaliesReport = {
  date: string;
  anomalies: Anomaly[];
  /** Whatever the day, until the person declares them. */
  undeclared: UndeclaredDeparture[];
};

export const getAnomalies = (teamId: string) =>
  getJson<AnomaliesReport>(`/v1/reports/team/${teamId}/anomalies/`);
