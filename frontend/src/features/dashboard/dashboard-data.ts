import { instantAt, today as currentDay, weekday, type Day } from "@/lib/day";

import { workWeek } from "./format";
import type { EmployeeDashboard } from "./types";

/**
 * Data source of the employee dashboard.
 *
 * The clocks API does not exist yet, so the dashboard shows empty values.
 * Set VITE_DEMO_DATA=true to display sample values instead (demos, screenshots).
 * When the API is ready, replace getEmployeeDashboard with an apiFetch call.
 */
export function getEmployeeDashboard(
  today: Day = currentDay(),
): EmployeeDashboard {
  return import.meta.env.VITE_DEMO_DATA === "true"
    ? demoDashboard(today)
    : emptyDashboard(today);
}

export function emptyDashboard(today: Day): EmployeeDashboard {
  return {
    clockedInAt: null,
    breakLabel: null,
    todayMinutes: 0,
    weekMinutes: 0,
    punctualityRate: null,
    lateCount: 0,
    overtimeMinutes: 0,
    week: workWeek(today).map((date) => ({ date, minutes: 0 })),
    history: [],
  };
}

export function demoDashboard(today: Day): EmployeeDashboard {
  const days = workWeek(today);
  const todayIndex = Math.min(weekday(today), 4);
  const sample = [486, 468, 498, 480, 392];
  const week = days.map((day, index) => ({
    date: day,
    minutes: index <= todayIndex ? sample[index] : 0,
  }));
  const shown = days[todayIndex];
  const yesterday = days[Math.max(todayIndex - 1, 0)];
  return {
    clockedInAt: instantAt(shown, "08:32"),
    breakLabel: "12:00 - 13:00",
    todayMinutes: sample[todayIndex],
    weekMinutes: week.reduce((sum, day) => sum + day.minutes, 0),
    punctualityRate: 96,
    lateCount: 1,
    overtimeMinutes: 255,
    week,
    history: [
      { type: "in", at: instantAt(shown, "08:32") },
      { type: "out", at: instantAt(yesterday, "18:05") },
      { type: "in", at: instantAt(yesterday, "08:28") },
    ],
  };
}
