import { describe, expect, it } from "vitest";

import { demoDashboard, emptyDashboard } from "./dashboard-data";

const wednesday = "2026-10-14";

describe("dashboard data", () => {
  it("starts empty until the clocks API exists", () => {
    const data = emptyDashboard(wednesday);
    expect(data.clockedInAt).toBeNull();
    expect(data.weekMinutes).toBe(0);
    expect(data.week).toHaveLength(5);
    expect(data.history).toEqual([]);
  });

  it("fills the demo week only up to today", () => {
    const data = demoDashboard(wednesday);
    expect(data.week.map((day) => day.minutes > 0)).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
    expect(data.weekMinutes).toBe(486 + 468 + 498);
    expect(data.clockedInAt).toBe("2026-10-14T06:32:00.000Z");
  });
});
