import { toDateKey } from "@/features/dashboard/format";
import type { Absence, PlannedUser, Schedule } from "@/features/planning/types";

/** First and last hour shown on the day timeline. */
export const DAY_START = 7;
export const DAY_END = 20;

export type Range = { from: string; to: string };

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

/** A refused remote day is spent at the office. */
const isRemote = (slot: Schedule) =>
  slot.work_mode === "remote" && slot.remote_status !== "rejected";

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
    const remote = work.every(isRemote);
    const first = work[0];
    const last = work[work.length - 1];
    return {
      ...base,
      status: `${remote ? "Télétravail" : "Sur site"} · ${shortTime(first.planned_start)} - ${shortTime(last.planned_end)}`,
      tone: remote ? ("remote" as const) : ("office" as const),
      slots: work.map((slot) => ({
        start: minutesOf(slot.planned_start),
        end: minutesOf(slot.planned_end),
        remote: isRemote(slot),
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
