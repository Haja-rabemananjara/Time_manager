import { toDateKey } from "@/features/dashboard/format";
import type { Absence, PlannedUser, Schedule } from "@/features/planning/types";

import type { Contract, TeamReport } from "./api";

/** First and last hour shown on the day timeline. */
export const DAY_START = 7;
export const DAY_END = 20;
/** Gap (hours) between worked and due hours that is worth a warning. */
export const HOURS_GAP = 2;

export type Range = { from: string; to: string };

const WORKDAYS_PER_WEEK = 5;

const parse = (iso: string) => new Date(`${iso}T00:00:00`);

export const fullName = (user: Pick<PlannedUser, "first_name" | "last_name">) =>
  `${user.first_name} ${user.last_name}`.trim();

export const initials = (user: Pick<PlannedUser, "first_name" | "last_name">) =>
  `${user.first_name[0] ?? ""}${user.last_name[0] ?? ""}`.toUpperCase();

/** Monday to Sunday of the week `offset` weeks away from `today`. */
export function weekRange(today: Date, offset = 0): Range {
  const monday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) + offset * 7);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return { from: toDateKey(monday), to: toDateKey(sunday) };
}

/** From the 1st of the month to `today`. */
export function monthRange(today: Date): Range {
  return {
    from: toDateKey(new Date(today.getFullYear(), today.getMonth(), 1)),
    to: toDateKey(today),
  };
}

const shortDay = (iso: string) =>
  parse(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

/** "13 oct. - 19 oct." */
export const rangeLabel = ({ from, to }: Range) =>
  from === to ? shortDay(from) : `${shortDay(from)} - ${shortDay(to)}`;

/** Every date of the range, bounds included. */
export function daysOf({ from, to }: Range): string[] {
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

const isWeekday = (iso: string) => {
  const weekday = parse(iso).getDay();
  return weekday !== 0 && weekday !== 6;
};

/** Days of the range a person is absent. */
export function absentDays(absences: Absence[], userId: string, range: Range) {
  const days = new Set<string>();
  for (const absence of absences) {
    if (absence.user.id !== userId) continue;
    for (const day of daysOf(range)) {
      if (day >= absence.start_date && day <= absence.end_date) days.add(day);
    }
  }
  return days;
}

/** Weekly hours of the contract running on `day`, per person. */
export function contractHours(contracts: Contract[], day: string) {
  const hours = new Map<string, number>();
  for (const contract of contracts) {
    const running =
      contract.start_date <= day &&
      (contract.end_date === null || contract.end_date >= day);
    if (running) hours.set(contract.user.id, Number(contract.weekly_hours));
  }
  return hours;
}

export type MemberRow = {
  id: string;
  name: string;
  /** Worked hours over the range. */
  worked: number;
  /** Hours due by the contract, without absence days; null without contract. */
  due: number | null;
  /** worked - due, null without contract. */
  gap: number | null;
};

/** Worked hours against the contract for each member; days after `today` are not due yet. */
export function memberRows(
  report: TeamReport,
  contracts: Contract[],
  absences: Absence[],
  range: Range,
  today: string,
): MemberRow[] {
  const weekly = contractHours(contracts, range.to);
  return report.per_member.map(({ user, total_hours }) => {
    const hours = weekly.get(user.id);
    let due: number | null = null;
    if (hours !== undefined) {
      const off = absentDays(absences, user.id, range);
      const workdays = daysOf(range).filter(
        (day) => day <= today && isWeekday(day) && !off.has(day),
      ).length;
      due = Math.round((hours / WORKDAYS_PER_WEEK) * workdays * 100) / 100;
    }
    return {
      id: user.id,
      name: fullName(user),
      worked: total_hours,
      due,
      gap: due === null ? null : Math.round((total_hours - due) * 100) / 100,
    };
  });
}

export type Attention = {
  id: string;
  tone: "danger" | "warning" | "info";
  title: string;
  detail: string;
};

const formatHours = (hours: number) => {
  const minutes = Math.round(Math.abs(hours) * 60);
  const text = `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
  return hours < 0 ? `-${text}` : `+${text}`;
};

const dayLabel = (iso: string) =>
  parse(iso).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

/** Things a manager should look at, worst first. */
export function attentionPoints(
  rows: MemberRow[],
  absences: Absence[],
  today: string,
): Attention[] {
  const points: Attention[] = [];
  for (const row of rows) {
    if (row.worked === 0 && (row.due ?? 0) > 0) {
      points.push({
        id: `missing-${row.id}`,
        tone: "danger",
        title: `${row.name} n'a aucun pointage`,
        detail: "Aucune heure enregistrée sur la période choisie.",
      });
    } else if (row.gap !== null && row.gap > HOURS_GAP) {
      points.push({
        id: `over-${row.id}`,
        tone: "warning",
        title: "Heures supplémentaires élevées",
        detail: `${row.name} est à ${formatHours(row.gap)} au-dessus de son contrat.`,
      });
    } else if (row.gap !== null && row.gap < -HOURS_GAP) {
      points.push({
        id: `under-${row.id}`,
        tone: "warning",
        title: "Heures en dessous du contrat",
        detail: `${row.name} est à ${formatHours(row.gap)} de son contrat.`,
      });
    }
  }
  const members = new Set(rows.map((row) => row.id));
  for (const absence of absences) {
    if (!members.has(absence.user.id) || absence.end_date < today) continue;
    const back = parse(absence.end_date);
    // Back on the next working day: Friday's return is Monday.
    do back.setDate(back.getDate() + 1);
    while (back.getDay() === 0 || back.getDay() === 6);
    points.push({
      id: `back-${absence.id}`,
      tone: "info",
      title: "Retour d'absence",
      detail: `${fullName(absence.user)} revient le ${dayLabel(toDateKey(back))}.`,
    });
  }
  const order = { danger: 0, warning: 1, info: 2 };
  return points.sort((a, b) => order[a.tone] - order[b.tone]);
}

/** "09:30:00" -> minutes since midnight. */
export const minutesOf = (time: string) => {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
};

/** Position of a time on the day timeline, as a percentage. */
export function timelinePercent(minutes: number) {
  const span = (DAY_END - DAY_START) * 60;
  const value = ((minutes - DAY_START * 60) / span) * 100;
  return Math.min(100, Math.max(0, value));
}

export type TimelineRow = {
  id: string;
  name: string;
  initials: string;
  status: string;
  tone: "office" | "remote" | "absent" | "none";
  slots: { start: number; end: number; remote: boolean }[];
};

const shortTime = (time: string) => time.slice(0, 5);

/** One row per member for today: planned work slots or absence. */
export function timelineRows(
  members: PlannedUser[],
  schedules: Schedule[],
  absences: Absence[],
  today: string,
): TimelineRow[] {
  return members.map((member) => {
    const base = {
      id: member.id,
      name: fullName(member),
      initials: initials(member),
    };
    const absence = absences.find(
      (item) =>
        item.user.id === member.id &&
        item.start_date <= today &&
        item.end_date >= today,
    );
    if (absence) {
      const until = parse(absence.end_date).toLocaleDateString("fr-FR", {
        day: "numeric",
        month: "short",
      });
      return {
        ...base,
        status: `Absent jusqu'au ${until}`,
        tone: "absent" as const,
        slots: [],
      };
    }
    const work = schedules
      .filter(
        (slot) =>
          slot.user.id === member.id &&
          slot.date === today &&
          slot.type === "work",
      )
      .sort((a, b) => a.planned_start.localeCompare(b.planned_start));
    if (work.length === 0) {
      return {
        ...base,
        status: "Rien de prévu",
        tone: "none" as const,
        slots: [],
      };
    }
    const remote = work.every((slot) => slot.work_mode === "remote");
    const first = work[0];
    const last = work[work.length - 1];
    return {
      ...base,
      status: `${remote ? "Télétravail" : "Sur site"} · ${shortTime(first.planned_start)} - ${shortTime(last.planned_end)}`,
      tone: remote ? ("remote" as const) : ("office" as const),
      slots: work.map((slot) => ({
        start: minutesOf(slot.planned_start),
        end: minutesOf(slot.planned_end),
        remote: slot.work_mode === "remote",
      })),
    };
  });
}

/** Remote days waiting for the manager's answer, soonest first. */
export function pendingRemote(schedules: Schedule[], memberIds: Set<string>) {
  return schedules
    .filter(
      (slot) =>
        slot.work_mode === "remote" &&
        slot.remote_status === "pending" &&
        memberIds.has(slot.user.id),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
}
