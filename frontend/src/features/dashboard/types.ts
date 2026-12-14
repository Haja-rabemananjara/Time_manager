export type ClockEvent = { type: "in" | "out"; at: string };

export type DayHours = { date: string; minutes: number };

/** Key figures of the month, as the reports compute them. Null without data. */
export type MonthFigures = {
  /** Share of on-time arrivals, from 0 to 100. */
  punctualityRate: number | null;
  lateCount: number;
  /** Time above the contract, 0 when below; null without contract. */
  overtimeMinutes: number | null;
};
