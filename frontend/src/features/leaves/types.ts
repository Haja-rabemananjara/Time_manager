import type { AbsenceType, PlannedUser } from "@/features/planning/types";

export type LeaveStatus = "pending" | "approved" | "rejected";

/** What can be asked for: a sick leave is declared, never requested. */
export type LeaveType = Exclude<AbsenceType, "sick" | "absence">;

/** One request, as GET /v1/leave-requests/ gives it. end_date is included. */
export type LeaveRequest = {
  id: string;
  requester: PlannedUser;
  reviewer: PlannedUser | null;
  absence: string | null;
  type: AbsenceType;
  start_date: string;
  end_date: string;
  status: LeaveStatus;
  created_at: string;
  decided_at: string | null;
  decision_comment: string;
};

export type LeaveDraft = {
  type: LeaveType;
  start_date: string;
  end_date: string;
};
