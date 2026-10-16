import { toDateKey, workWeek } from "./format";
import type { EmployeeDashboard } from "./types";

/**
 * Data source of the employee dashboard.
 *
 * The clocks API does not exist yet, so the dashboard shows empty values.
 * Set VITE_DEMO_DATA=true to display sample values instead (demos, screenshots).
 * When the API is ready, replace getEmployeeDashboard with an apiFetch call.
 */
export function getEmployeeDashboard(now = new Date()): EmployeeDashboard {
  return import.meta.env.VITE_DEMO_DATA === "true"
    ? demoDashboard(now)
    : emptyDashboard(now);
}

export function emptyDashboard(now: Date): EmployeeDashboard {
  return {
    clockedInAt: null,
    breakLabel: null,
    todayMinutes: 0,
    weekMinutes: 0,
    punctualityRate: null,
    lateCount: 0,
    overtimeMinutes: 0,
    week: workWeek(now).map((day) => ({ date: toDateKey(day), minutes: 0 })),
    history: [],
  };
}

function at(day: Date, hours: number, minutes: number): string {
  const value = new Date(day);
  value.setHours(hours, minutes, 0, 0);
  return value.toISOString();
}

export function demoDashboard(now: Date): EmployeeDashboard {
  const days = workWeek(now);
  const todayIndex = Math.min((now.getDay() + 6) % 7, 4);
  const sample = [486, 468, 498, 480, 392];
  const week = days.map((day, index) => ({
    date: toDateKey(day),
    minutes: index <= todayIndex ? sample[index] : 0,
  }));
  const today = days[todayIndex];
  const yesterday = days[Math.max(todayIndex - 1, 0)];
  return {
    clockedInAt: at(today, 8, 32),
    breakLabel: "12:00 - 13:00",
    todayMinutes: sample[todayIndex],
    weekMinutes: week.reduce((sum, day) => sum + day.minutes, 0),
    punctualityRate: 96,
    lateCount: 1,
    overtimeMinutes: 255,
    week,
    history: [
      { type: "in", at: at(today, 8, 32) },
      { type: "out", at: at(yesterday, 18, 5) },
      { type: "in", at: at(yesterday, 8, 28) },
    ],
  };
}
