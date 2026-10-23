import { fetchAll } from "@/features/planning/api";
import { apiFetch } from "@/lib/api-client";

/** Who a report line belongs to. */
export type ReportPerson = {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
};

/** One member of GET /v1/reports/team/{id}/. Hours are decimal. */
export type MemberStats = {
  user: ReportPerson;
  total_hours: number;
  daily_avg: number;
  weekly_avg: number;
  /** Late arrivals over the period, once the backend sends it. */
  late_count?: number;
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

/** GET /v1/reports/employee/{id}/?from=&to= (weeks start on Monday). */
export type EmployeeReport = {
  user: ReportPerson;
  total_hours: number;
  weeks: { week_start: string; hours: number }[];
};

/** GET /v1/contracts/ */
export type Contract = {
  id: string;
  user: ReportPerson;
  weekly_hours: string;
  start_date: string;
  end_date: string | null;
};

/** GET /v1/absences/ (the type may be hidden as "absence"). */
export type AbsenceRow = {
  id: string;
  user: ReportPerson;
  type: string;
  start_date: string;
  end_date: string;
};

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as T;
}

const period = (from: string, to: string) =>
  new URLSearchParams({ from, to }).toString();

export const getTeamReport = (teamId: string, from: string, to: string) =>
  getJson<TeamReport>(`/v1/reports/team/${teamId}/?${period(from, to)}`);

export const getEmployeeReport = (userId: string, from: string, to: string) =>
  getJson<EmployeeReport>(
    `/v1/reports/employee/${userId}/?${period(from, to)}`,
  );

export const getContracts = () => fetchAll<Contract>("/v1/contracts/");

export const getAbsences = (from: string, to: string) =>
  fetchAll<AbsenceRow>("/v1/absences/", { date_from: from, date_to: to });
