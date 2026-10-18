import type { Role } from "@/features/auth/jwt";

export type ScheduleType = "work" | "leave" | "sick" | "training";
export type WorkMode = "office" | "remote";
export type RemoteStatus = "" | "pending" | "approved" | "rejected";

/** The person a slot belongs to (backend PlannedUserSerializer). */
export type PlannedUser = {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
};

/** A planned slot as returned by GET /api/v1/schedules/. Times are "HH:MM:SS". */
export type Schedule = {
  id: string;
  user: PlannedUser;
  date: string;
  planned_start: string;
  planned_end: string;
  type: ScheduleType;
  work_mode: WorkMode;
  remote_status: RemoteStatus;
  created_by: string;
  created_at: string;
  updated_at: string;
};

/** "absence" is what a manager sees instead of a health or family reason. */
export type AbsenceType =
  "paid_leave" | "rtt" | "sick" | "family" | "unpaid" | "other" | "absence";

/** An absence as returned by GET /api/v1/absences/. end_date is included. */
export type Absence = {
  id: string;
  user: PlannedUser;
  type: AbsenceType;
  start_date: string;
  end_date: string;
};

/** Body of POST and PATCH /api/v1/schedules/. Times are "HH:MM". */
export type SlotInput = {
  user_id: string;
  date: string;
  planned_start: string;
  planned_end: string;
  type: ScheduleType;
  work_mode: WorkMode;
};

/** Someone shown in the team view. */
export type Person = PlannedUser & { role: Role };

export const TYPE_LABELS: Record<ScheduleType, string> = {
  work: "Travail",
  leave: "Congé",
  sick: "Arrêt maladie",
  training: "Formation",
};

export const MODE_LABELS: Record<WorkMode, string> = {
  office: "Bureau",
  remote: "Télétravail",
};

export const ABSENCE_LABELS: Record<AbsenceType, string> = {
  paid_leave: "Congés payés",
  rtt: "RTT",
  sick: "Arrêt maladie",
  family: "Congé familial",
  unpaid: "Congé sans solde",
  other: "Absence",
  absence: "Absence",
};

export function personName(
  person: Pick<PlannedUser, "first_name" | "last_name">,
) {
  return `${person.first_name} ${person.last_name}`.trim();
}
