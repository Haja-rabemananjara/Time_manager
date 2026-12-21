import { describe, expect, it } from "vitest";

import { formatMinutes, workWeek } from "./format";

describe("dashboard format helpers", () => {
  it("formats durations in hours and minutes", () => {
    expect(formatMinutes(0)).toBe("0 h");
    expect(formatMinutes(480)).toBe("8 h");
    expect(formatMinutes(392)).toBe("6 h 32");
    expect(formatMinutes(65)).toBe("1 h 05");
  });

  it("lists Monday to Friday of the current week", () => {
    expect(workWeek("2026-10-14")).toEqual([
      "2026-10-12",
      "2026-10-13",
      "2026-10-14",
      "2026-10-15",
      "2026-10-16",
    ]);
    expect(workWeek("2026-10-18")[0]).toBe("2026-10-12");
  });
});
