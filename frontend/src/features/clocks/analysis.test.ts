import { describe, expect, it } from "vitest";

import type { OpenClock } from "@/features/dashboard/hooks/use-clock";

import { clockRows, clockStats, weeklyHours } from "./analysis";
import { rangeBounds } from "./api";

const clock = (over: Partial<OpenClock> = {}): OpenClock => ({
  id: "c1",
  clock_in: "2026-11-02T09:00:00+01:00",
  clock_out: "2026-11-02T17:30:00+01:00",
  work_mode: "office",
  status: "active",
  ...over,
});

describe("rangeBounds", () => {
  it("covers the last day entirely", () => {
    const { date_from, date_to } = rangeBounds({
      from: "2026-11-02",
      to: "2026-11-03",
    });
    // Midnight in Paris (UTC+1 in November), whatever the zone of the browser.
    expect(date_from).toBe("2026-11-01T23:00:00.000Z");
    expect(date_to).toBe("2026-11-03T23:00:00.000Z");
  });
});

describe("clockStats", () => {
  it("adds up the period", () => {
    const stats = clockStats(
      {
        total_hours: 15,
        days: [
          { date: "2026-11-02", hours: 8 },
          { date: "2026-11-03", hours: 7 },
        ],
      },
      [
        clock({ id: "a", work_mode: "remote" }),
        clock({ id: "b", work_mode: "remote" }),
        clock({ id: "c", status: "incomplete", clock_out: null }),
        clock({ id: "d", status: "superseded", work_mode: "remote" }),
      ],
    );
    expect(stats).toEqual({
      hours: 15,
      days: 2,
      dailyAverage: 7.5,
      remoteDays: 1,
      toFix: 1,
    });
  });

  it("has no average without a worked day", () => {
    const stats = clockStats({ total_hours: 0, days: [] }, []);
    expect(stats.dailyAverage).toBe(0);
  });
});

describe("weeklyHours", () => {
  it("groups the days by week, oldest first", () => {
    const weeks = weeklyHours([
      { date: "2026-11-09", hours: 7 },
      { date: "2026-11-02", hours: 8 },
      { date: "2026-11-03", hours: 6.5 },
    ]);
    expect(weeks.map(({ label, hours }) => ({ label, hours }))).toEqual([
      { label: "S45", hours: 14.5 },
      { label: "S46", hours: 7 },
    ]);
  });
});

describe("clockRows", () => {
  it("describes a finished clock", () => {
    expect(clockRows([clock()])[0]).toMatchObject({
      arrival: "09:00",
      departure: "17:30",
      minutes: 510,
      mode: "Bureau",
      status: "Terminé",
    });
  });

  it("keeps the running and the forgotten clocks, without any duration", () => {
    const rows = clockRows([
      clock({ id: "open", clock_out: null, work_mode: "remote" }),
      clock({ id: "lost", clock_out: null, status: "incomplete" }),
    ]);
    expect(rows[0]).toMatchObject({
      departure: "--:--",
      minutes: null,
      mode: "Télétravail",
      status: "En cours",
    });
    expect(rows[1].status).toBe("À régulariser");
    expect(rows.map((row) => row.fixable)).toEqual([false, true]);
    expect(rows[1].clockIn).toBe("2026-11-02T09:00:00+01:00");
  });

  it("offers to correct a finished clock for 30 days", () => {
    const at = (day: string) =>
      clockRows([clock()], new Date(`${day}T12:00:00Z`))[0].correctable;
    expect(at("2026-12-01")).toBe(true);
    expect(at("2026-12-03")).toBe(false);
    const running = clock({ clock_out: null });
    expect(
      clockRows([running], new Date(running.clock_in))[0].correctable,
    ).toBe(false);
  });
  
  it("hides a replaced clock", () => {
    expect(clockRows([clock({ status: "superseded" })])).toEqual([]);
  });
});
