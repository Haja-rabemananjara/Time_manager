import { describe, expect, it } from "vitest";

import { formatMinutes, isoWeek, toDateKey, workWeek } from "./format";

describe("dashboard format helpers", () => {
  it("formats durations in hours and minutes", () => {
    expect(formatMinutes(0)).toBe("0 h");
    expect(formatMinutes(480)).toBe("8 h");
    expect(formatMinutes(392)).toBe("6 h 32");
    expect(formatMinutes(65)).toBe("1 h 05");
  });

  it("computes the ISO week number", () => {
    expect(isoWeek(new Date(2026, 9, 9))).toBe(41);
    expect(isoWeek(new Date(2026, 0, 1))).toBe(1);
    expect(isoWeek(new Date(2027, 0, 1))).toBe(53);
  });

  it("lists Monday to Friday of the current week", () => {
    const days = workWeek(new Date(2026, 9, 14)).map(toDateKey);
    expect(days).toEqual([
      "2026-10-12",
      "2026-10-13",
      "2026-10-14",
      "2026-10-15",
      "2026-10-16",
    ]);
    expect(workWeek(new Date(2026, 9, 18)).map(toDateKey)[0]).toBe(
      "2026-10-12",
    );
  });
});
