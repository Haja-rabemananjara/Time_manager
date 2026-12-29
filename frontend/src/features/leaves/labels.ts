import { ABSENCE_LABELS } from "@/features/planning/types";
import { formatDay, type Day } from "@/lib/day";

import type { LeaveRequest, LeaveType } from "./types";

/** In the order of the form. */
export const LEAVE_TYPES: Record<LeaveType, string> = {
  paid_leave: ABSENCE_LABELS.paid_leave,
  rtt: ABSENCE_LABELS.rtt,
  family: ABSENCE_LABELS.family,
  unpaid: ABSENCE_LABELS.unpaid,
  other: "Autre",
};

const longDay = (day: Day) =>
  formatDay(day, { day: "numeric", month: "long", year: "numeric" });

/** "le 7 janvier 2027" or "du 7 janvier 2027 au 9 janvier 2027". */
export const periodOf = ({
  start_date,
  end_date,
}: Pick<LeaveRequest, "start_date" | "end_date">) =>
  start_date === end_date
    ? `le ${longDay(start_date)}`
    : `du ${longDay(start_date)} au ${longDay(end_date)}`;
