import { toDateKey } from "@/features/dashboard/format";
import type { Schedule } from "@/features/planning/types";

import type {
  AbsenceRow,
  Contract,
  MemberStats,
  ReportPerson,
  TeamReport,
  WeekHours,
} from "./api";

/** Everything the team sections of the report page need. */
export type Breakdown = {
  reports: TeamReport[];
  contracts: Contract[];
  absences: AbsenceRow[];
  schedules: Schedule[];
  /** Direction (pole) of each visible user, by user id. */
  directions: Record<string, Direction>;
};

/** Every member of the loaded teams, once each.
 */
export function members(data: Breakdown): MemberStats[] {
  const seen = new Map<string, MemberStats>();
  for (const report of data.reports) {
    for (const member of report.per_member) {
      if (!seen.has(member.user.id)) seen.set(member.user.id, member);
    }
  }
  return [...seen.values()];
}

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
  /** Hours due by the contracts over the same days; null without contract. */
  planned: number | null;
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

/** The weeks of one person, whichever report they come from. */
type WeeklyPerson = { user: { id: string }; weeks: WeekHours[] };

/** Hours per week for the given people (everyone when `ids` is null). */
export function weeklyTotals(
  employees: WeeklyPerson[],
  ids: Set<string> | null,
  range: Range,
  today: string,
  contracts: Contract[] = [],
): WeekTotal[] {
  const people = employees
    .map((employee) => employee.user.id)
    .filter((id) => !ids || ids.has(id));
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
    const workdays = daysOf({ from: toDateKey(first), to: lastKey }).filter(
      isWeekday,
    ).length;
    const weekly = people
      .map((id) => weeklyContract(contracts, id, lastKey))
      .filter((hours): hours is number => hours !== null);
    const planned = weekly.length
      ? Math.round(
          (weekly.reduce((sum, hours) => sum + hours, 0) / WORKDAYS_PER_WEEK) *
            workdays *
            100,
        ) / 100
      : null;
    return {
      weekStart,
      label: `Sem. ${isoWeek(monday)}`,
      range: `${short(first)} - ${short(parse(lastKey))}`,
      hours: Math.round((totals.get(weekStart) ?? 0) * 100) / 100,
      planned,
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

export type AbsenceReason = { type: string; days: number; share: number };

/** Weekdays of absence in the period per reason, most frequent first. */
export function absenceReasons(
  absences: AbsenceRow[],
  range: Range,
): AbsenceReason[] {
  const workdays = daysOf(range).filter(isWeekday);
  const days = new Map<string, number>();
  for (const absence of absences) {
    const count = workdays.filter(
      (day) => absence.start_date <= day && absence.end_date >= day,
    ).length;
    if (count) days.set(absence.type, (days.get(absence.type) ?? 0) + count);
  }
  const total = [...days.values()].reduce((sum, count) => sum + count, 0);
  return [...days]
    .map(([type, count]) => ({ type, days: count, share: count / total }))
    .sort((a, b) => b.days - a.days);
}

export type OvertimeLeader = { id: string; name: string; hours: number };

/** People with the most overtime, once each even if they are in several teams. */
export function overtimeLeaders(
  rows: CollaboratorRow[],
  limit = 6,
): OvertimeLeader[] {
  const people = new Map<string, OvertimeLeader>();
  for (const row of rows) {
    if (row.overtime && !people.has(row.id)) {
      people.set(row.id, {
        id: row.id,
        name: row.name || row.email,
        hours: row.overtime,
      });
    }
  }
  return [...people.values()].sort((a, b) => b.hours - a.hours).slice(0, limit);
}

export type TimeSplit = { onSite: number; remote: number; absent: number };

/** Planned days on site, remote or absent; shares of the total, or null when empty. */
export function timeSplit(
  schedules: Schedule[],
  absences: AbsenceRow[],
  ids: Set<string> | null,
  range: Range,
): TimeSplit | null {
  const keep = (userId: string) => !ids || ids.has(userId);
  const work = schedules.filter(
    (slot) =>
      slot.type === "work" &&
      keep(slot.user.id) &&
      slot.date >= range.from &&
      slot.date <= range.to,
  );
  const remote = work.filter(
    (slot) => slot.work_mode === "remote" && slot.remote_status !== "rejected",
  ).length;
  const onSite = work.length - remote;
  const workdays = daysOf(range).filter(isWeekday);
  const absent = absences
    .filter((absence) => keep(absence.user.id))
    .reduce(
      (sum, absence) =>
        sum +
        workdays.filter(
          (day) => absence.start_date <= day && absence.end_date >= day,
        ).length,
      0,
    );
  const total = onSite + remote + absent;
  if (!total) return null;
  return {
    onSite: onSite / total,
    remote: remote / total,
    absent: absent / total,
  };
}

/** A direction (the user's pole), or the fallback group when it is empty. */
export type Direction = { id: string; name: string };

const NO_DIRECTION: Direction = { id: "none", name: "Sans direction" };

const directionOf = (data: Breakdown, userId: string): Direction =>
  data.directions[userId] ?? NO_DIRECTION;

/** Directions in the subject's order, the fallback group last. */
function sortDirections<T extends { id: string }>(rows: T[], order: string[]) {
  const rank = (id: string) =>
    id === NO_DIRECTION.id ? order.length : order.indexOf(id);
  return [...rows].sort((a, b) => rank(a.id) - rank(b.id));
}

export type DirectionCompletion = Direction & {
  /** Hours worked / hours due by the contracts, null without contract. */
  ratio: number | null;
};

/** Share of the contract hours each direction worked, each person counted once. */
export function directionCompletion(
  data: Breakdown,
  rows: CollaboratorRow[],
  order: string[],
): DirectionCompletion[] {
  const seen = new Set<string>();
  const groups = new Map<
    string,
    DirectionCompletion & { worked: number; due: number }
  >();
  for (const row of rows) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    const direction = directionOf(data, row.id);
    const group = groups.get(direction.id) ?? {
      ...direction,
      ratio: null,
      worked: 0,
      due: 0,
    };
    if (row.due !== null) {
      group.worked += row.worked;
      group.due += row.due;
    }
    groups.set(direction.id, group);
  }
  return sortDirections(
    [...groups.values()].map(({ id, name, worked, due }) => ({
      id,
      name,
      ratio: due > 0 ? worked / due : null,
    })),
    order,
  );
}

export type SitePresence = Direction & {
  /** Monday to Friday: share of the planned work slots on site, null if none. */
  days: (number | null)[];
};

/** For each direction and weekday, the share of planned work slots on site. */
export function sitePresence(
  data: Breakdown,
  ids: Set<string> | null,
  range: Range,
  order: string[],
): SitePresence[] {
  const slots = data.schedules.filter(
    (slot) =>
      slot.type === "work" &&
      (!ids || ids.has(slot.user.id)) &&
      slot.date >= range.from &&
      slot.date <= range.to,
  );
  const groups = new Map<string, Direction>();
  for (const slot of slots) {
    const direction = directionOf(data, slot.user.id);
    groups.set(direction.id, direction);
  }
  return sortDirections(
    [...groups.values()].map((direction) => {
      const mine = slots.filter(
        (slot) => directionOf(data, slot.user.id).id === direction.id,
      );
      const days = [1, 2, 3, 4, 5].map((weekday) => {
        const ofDay = mine.filter(
          (slot) => parse(slot.date).getDay() === weekday,
        );
        if (ofDay.length === 0) return null;
        const onSite = ofDay.filter(
          (slot) =>
            slot.work_mode === "office" || slot.remote_status === "rejected",
        ).length;
        return onSite / ofDay.length;
      });
      return { ...direction, days };
    }),
    order,
  );
}
