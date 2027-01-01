import type { Pole } from "@/features/users/types";

/**
 * Presence status of one account today, as computed by the backend
 * (apps/presence). Meetings and business trips have no backend source yet,
 * so they are not part of this union.
 */
export type PresenceStatus =
  "office" | "remote" | "leave" | "unavailable" | "left" | "off" | "absent";

/** One row of GET /api/v1/presence/today. Never carries an absence reason. */
export type PresenceEntry = {
  id: string;
  first_name: string;
  last_name: string;
  role: "employee" | "manager" | "admin";
  pole: Pole | "";
  status: PresenceStatus;
  work_mode: "office" | "remote" | null;
  /** ISO 8601 datetime of the first clock today, or null. */
  arrival: string | null;
  /** ISO 8601 datetime of the last clock today, or null while still clocked in. */
  departure: string | null;
  teams: string[];
  managers: string[];
};

export type PresenceResponse = {
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  results: PresenceEntry[];
};
