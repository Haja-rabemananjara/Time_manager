import { describe, expect, it } from "vitest";

import type { GlobalReport } from "@/features/reports/types";

import { monthFigures, recentEvents, weekHours } from "./dashboard-data";
import type { OpenClock } from "./hooks/use-clock";

const clock = (
  clock_in: string,
  clock_out: string | null,
  status = "active",
): OpenClock => ({
  id: clock_in,
  clock_in,
  clock_out,
  work_mode: "office",
  status,
});

const report = (punctuality: number | null, hours_balance: number | null) =>
  ({
    kpis: [
      { key: "punctuality", value: punctuality },
      { key: "hours_balance", value: hours_balance },
    ],
  }) as GlobalReport;

const arrivals = { tolerance: 10, total: 9, late: 2, buckets: [] };

describe("weekHours", () => {
  it("gives the five working days, empty ones included", () => {
    const week = weekHours("2026-10-14", {
      total_hours: 11.5,
      days: [
        { date: "2026-10-12", hours: 7.5 },
        { date: "2026-10-14", hours: 4 },
      ],
    });
    expect(week).toEqual([
      { date: "2026-10-12", minutes: 450 },
      { date: "2026-10-13", minutes: 0 },
      { date: "2026-10-14", minutes: 240 },
      { date: "2026-10-15", minutes: 0 },
      { date: "2026-10-16", minutes: 0 },
    ]);
  });
});

describe("recentEvents", () => {
  it("lists arrivals and departures, newest first", () => {
    const events = recentEvents([
      clock("2026-10-13T07:00:00Z", "2026-10-13T15:00:00Z"),
      clock("2026-10-14T07:00:00Z", null),
      clock("2026-10-13T06:00:00Z", "2026-10-13T14:00:00Z", "superseded"),
    ]);
    expect(events).toEqual([
      { type: "in", at: "2026-10-14T07:00:00Z" },
      { type: "out", at: "2026-10-13T15:00:00Z" },
      { type: "in", at: "2026-10-13T07:00:00Z" },
    ]);
  });

  it("stops after a few lines", () => {
    const many = Array.from({ length: 5 }, (_, index) =>
      clock(`2026-10-1${index}T07:00:00Z`, `2026-10-1${index}T15:00:00Z`),
    );
    expect(recentEvents(many)).toHaveLength(6);
  });
});

describe("monthFigures", () => {
  it("reads the figures of the reports", () => {
    expect(monthFigures(report(91.7, 1.5), arrivals)).toEqual({
      punctualityRate: 91.7,
      lateCount: 2,
      overtimeMinutes: 90,
    });
  });

  it("has no overtime below the contract, and no figure without data", () => {
    expect(monthFigures(report(80, -6), arrivals).overtimeMinutes).toBe(0);
    expect(monthFigures(report(null, null), arrivals)).toMatchObject({
      punctualityRate: null,
      overtimeMinutes: null,
    });
  });
});
