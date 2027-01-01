import { fetchAll } from "@/features/planning/api";
import type { Pole } from "@/features/users/types";
import { apiFetch } from "@/lib/api-client";

/** Who a report line belongs to. */
export type ReportPerson = {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  pole: Pole | null;
};

export type WeekHours = { week_start: string; hours: number };

/** Planned work slots of one weekday (0 = Monday); a refused remote day is on site. */
export type PlannedSlots = { weekday: number; on_site: number; remote: number };

/** One member of GET /v1/reports/team/{id}/. Hours are decimal. */
export type MemberStats = {
  user: ReportPerson;
  total_hours: number;
  daily_avg: number;
  weekly_avg: number;
  late_count: number;
  /** Hours owed so far, null without a contract. */
  due_hours: number | null;
  /** Worked minus owed, null without a contract. */
  gap_hours: number | null;
  /** Hours week by week, so the charts need no call per member. */
  weeks: WeekHours[];
  /** Counted by the server: a large company has too many slots to download. */
  planned_slots: PlannedSlots[];
};

/** GET /v1/reports/team/{id}/?from=&to= */
export type TeamReport = {
  team: { id: string; name: string };
  date_from: string;
  date_to: string;
  daily_avg: number;
  weekly_avg: number;
  /** Public holidays of the period: nothing is due on those days. */
  holidays: string[];
  per_member: MemberStats[];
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

export const getContracts = () => fetchAll<Contract>("/v1/contracts/");

export const getAbsences = (from: string, to: string) =>
  fetchAll<AbsenceRow>("/v1/absences/", { date_from: from, date_to: to });

export type ExportFormat = "csv" | "pdf";

/** Downloads GET /v1/reports/export/{format}/; the server writes the audit line. */
export async function downloadExport(
  format: ExportFormat,
  from: string,
  to: string,
  target?: string,
): Promise<void> {
  const params = new URLSearchParams({ from, to });
  if (target) params.set("target", target);
  const response = await apiFetch(`/v1/reports/export/${format}/?${params}`);
  await saveFile(response, `rapport-${from}-${to}.${format}`);
}

/** Downloads GET /v1/reports/timesheet/: one's own, or `user`'s. month is YYYY-MM. */
export async function downloadTimesheet(
  month: string,
  user?: string,
): Promise<void> {
  const params = new URLSearchParams({ month, ...(user ? { user } : {}) });
  const response = await apiFetch(`/v1/reports/timesheet/?${params}`);
  await saveFile(response, `releve-heures-${month}.pdf`);
}

async function saveFile(response: Response, name: string): Promise<void> {
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** One KPI value, without trend: a point of the history. */
export type KpiValue = {
  key: string;
  label: string;
  unit: string;
  value: number | null;
};

/** GET /v1/reports/history/?from=&to=&target=: KPIs month by month. */
export type KpiHistory = {
  target: string;
  date_from: string;
  date_to: string;
  months: {
    month: string;
    date_from: string;
    date_to: string;
    /** At least one clock in the month: months without any are not drawn. */
    has_data: boolean;
    kpis: KpiValue[];
  }[];
};
