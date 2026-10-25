import { toDateKey } from "@/features/dashboard/format";

import type {
  AbsenceRow,
  Contract,
  EmployeeReport,
  ReportPerson,
  TeamReport,
} from "./api";

/** Everything the team sections of the report page need. */
export type Breakdown = {
  reports: TeamReport[];
  employees: EmployeeReport[];
  contracts: Contract[];
  absences: AbsenceRow[];
};

export type Range = { from: string; to: string };

/** Below this share of the contract, the bar turns to a warning colour. */
export const LOW_RATIO = 0.9;
const WORKDAYS_PER_WEEK = 5;

const parse = (iso: string) => new Date(`${iso}T00:00:00`);

const name = (person: ReportPerson) =>
  `${person.first_name} ${person.last_name}`.trim();

const initials = (person: ReportPerson) =>
  `${person.first_name[0] ?? ""}${person.last_name[0] ?? ""}`.toUpperCase();

function daysOf({ from, to }: Range): string[] {
  const days: string[] = [];
  for (
    let day = parse(from);
    toDateKey(day) <= to;
    day.setDate(day.getDate() + 1)
  ) {
    days.push(toDateKey(day));
  }
  return days;
}

const isWeekday = (iso: string) => ![0, 6].includes(parse(iso).getDay());

function absentDays(absences: AbsenceRow[], userId: string, range: Range) {
  return new Set(
    daysOf(range).filter((day) =>
      absences.some(
        (absence) =>
          absence.user.id === userId &&
          absence.start_date <= day &&
          absence.end_date >= day,
      ),
    ),
  );
}

function weeklyContract(contracts: Contract[], userId: string, day: string) {
  const contract = contracts.find(
    (item) =>
      item.user.id === userId &&
      item.start_date <= day &&
      (item.end_date === null || item.end_date >= day),
  );
  return contract ? Number(contract.weekly_hours) : null;
}

export type CollaboratorRow = {
  key: string;
  id: string;
  name: string;
  email: string;
  initials: string;
  teamId: string;
  teamName: string;
  worked: number;
  /** Hours due by the contract up to today, absences left out; null without contract. */
  due: number | null;
  /** worked / due, null without contract or nothing due. */
  ratio: number | null;
  /** Hours above the contract, 0 when below. */
  overtime: number | null;
  /** Late arrivals, null until the backend sends `late_count`. */
  late: number | null;
  absenceDays: number;
};

/** One line per member and team, as in the mockup table. */
export function collaboratorRows(
  data: Breakdown,
  range: Range,
  today: string,
): CollaboratorRow[] {
  const end = range.to < today ? range.to : today;
  return data.reports.flatMap((report) =>
    report.per_member.map((member) => {
      const id = member.user.id;
      const off = absentDays(data.absences, id, range);
      const weekly = weeklyContract(data.contracts, id, end);
      const workdays = daysOf({ from: range.from, to: end }).filter(
        (day) => isWeekday(day) && !off.has(day),
      ).length;
      const due =
        weekly === null || range.from > end
          ? null
          : Math.round((weekly / WORKDAYS_PER_WEEK) * workdays * 100) / 100;
      return {
        key: `${report.team.id}-${id}`,
        id,
        name: name(member.user),
        email: member.user.email,
        initials: initials(member.user),
        teamId: report.team.id,
        teamName: report.team.name,
        worked: member.total_hours,
        due,
        ratio: due ? member.total_hours / due : null,
        overtime:
          due === null
            ? null
            : Math.max(0, Math.round((member.total_hours - due) * 100) / 100),
        late: member.late_count ?? null,
        absenceDays: off.size,
      };
    }),
  );
}

export type TeamShare = {
  id: string;
  name: string;
  hours: number;
  share: number;
};

/** Hours of each team and its share of the total, biggest first. */
export function teamShares(reports: TeamReport[]): TeamShare[] {
  const totals = reports.map((report) => ({
    id: report.team.id,
    name: report.team.name,
    hours: report.per_member.reduce(
      (sum, member) => sum + member.total_hours,
      0,
    ),
  }));
  const all = totals.reduce((sum, team) => sum + team.hours, 0);
  return totals
    .map((team) => ({ ...team, share: all ? team.hours / all : 0 }))
    .sort((a, b) => b.hours - a.hours);
}

export type WeekTotal = {
  weekStart: string;
  label: string;
  range: string;
  hours: number;
  /** The period or today cuts the week short. */
  partial: boolean;
};

const short = (date: Date) =>
  date.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

/** ISO week number of a Monday. */
function isoWeek(monday: Date) {
  const thursday = new Date(monday);
  thursday.setDate(monday.getDate() + 3);
  const firstThursday = new Date(thursday.getFullYear(), 0, 4);
  return (
    1 +
    Math.round(
      ((thursday.getTime() - firstThursday.getTime()) / 86_400_000 -
        3 +
        ((firstThursday.getDay() + 6) % 7)) /
        7,
    )
  );
}

/** Hours per week for the given people (everyone when `ids` is null). */
export function weeklyTotals(
  employees: EmployeeReport[],
  ids: Set<string> | null,
  range: Range,
  today: string,
): WeekTotal[] {
  const totals = new Map<string, number>();
  for (const employee of employees) {
    if (ids && !ids.has(employee.user.id)) continue;
    for (const week of employee.weeks) {
      totals.set(
        week.week_start,
        (totals.get(week.week_start) ?? 0) + week.hours,
      );
    }
  }
  return [...totals.keys()].sort().map((weekStart) => {
    const monday = parse(weekStart);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    const first = weekStart < range.from ? parse(range.from) : monday;
    const lastKey = [toDateKey(sunday), range.to, today].sort()[0];
    return {
      weekStart,
      label: `Sem. ${isoWeek(monday)}`,
      range: `${short(first)} - ${short(parse(lastKey))}`,
      hours: Math.round((totals.get(weekStart) ?? 0) * 100) / 100,
      partial: weekStart < range.from || lastKey < toDateKey(sunday),
    };
  });
}

const decimal = (value: number) => value.toFixed(2).replace(".", ",");

/** Table rows as a CSV file for Excel (semicolons, French decimals). */
export function toCsv(rows: CollaboratorRow[]): string {
  const header = [
    "Collaborateur",
    "Équipe",
    "Heures réalisées",
    "Heures dues",
    "Contrat (%)",
    "Heures sup",
    "Retards",
    "Absences (j)",
  ];
  const lines = rows.map((row) => [
    row.name,
    row.teamName,
    decimal(row.worked),
    row.due === null ? "" : decimal(row.due),
    row.ratio === null ? "" : String(Math.round(row.ratio * 100)),
    row.overtime === null ? "" : decimal(row.overtime),
    row.late === null ? "" : String(row.late),
    String(row.absenceDays),
  ]);
  const escape = (cell: string) =>
    /[;"\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
  return [header, ...lines]
    .map((line) => line.map(escape).join(";"))
    .join("\n");
}
