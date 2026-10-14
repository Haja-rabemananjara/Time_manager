export type ClockEvent = { type: "in" | "out"; at: string };

export type DayHours = { date: string; minutes: number };

/** Everything the employee dashboard shows. Durations are in minutes. */
export type EmployeeDashboard = {
  /** Start of the current shift, or null when the employee is not clocked in. */
  clockedInAt: string | null;
  breakLabel: string | null;
  todayMinutes: number;
  weekMinutes: number;
  /** Share of on-time arrivals this month, from 0 to 100. Null without data. */
  punctualityRate: number | null;
  lateCount: number;
  overtimeMinutes: number;
  week: DayHours[];
  history: ClockEvent[];
};
