import { describe, expect, it } from "vitest";

import { formatDay, periodRange } from "./period";

const THURSDAY = new Date(2026, 9, 22);

describe("periodRange", () => {
  it("starts the week on Monday", () => {
    expect(periodRange("week", THURSDAY)).toEqual({
      from: "2026-10-19",
      to: "2026-10-22",
    });
  });

  it("keeps Sunday in the week that started on Monday", () => {
    expect(periodRange("week", new Date(2026, 9, 25)).from).toBe("2026-10-19");
  });

  it("starts the month on the 1st", () => {
    expect(periodRange("month", THURSDAY).from).toBe("2026-10-01");
  });

  it("starts the quarter on its first month", () => {
    expect(periodRange("quarter", new Date(2026, 7, 14)).from).toBe(
      "2026-07-01",
    );
  });

  it("starts the year on January 1st", () => {
    expect(periodRange("year", THURSDAY).from).toBe("2026-01-01");
  });
});

describe("formatDay", () => {
  it("formats an ISO date in French", () => {
    expect(formatDay("2026-10-01")).toBe("1 octobre");
  });
});
