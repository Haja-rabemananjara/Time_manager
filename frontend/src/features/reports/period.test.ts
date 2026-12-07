import { describe, expect, it } from "vitest";

import { formatDay, periodLabel, periodRange } from "./period";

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

describe("periodRange in the past", () => {
  it("gives the whole week before", () => {
    expect(periodRange("week", THURSDAY, 1)).toEqual({
      from: "2026-10-12",
      to: "2026-10-18",
    });
  });

  it("gives whole months, across the new year", () => {
    expect(periodRange("month", THURSDAY, 1)).toEqual({
      from: "2026-09-01",
      to: "2026-09-30",
    });
    expect(periodRange("month", THURSDAY, 10)).toEqual({
      from: "2025-12-01",
      to: "2025-12-31",
    });
  });

  it("gives the whole quarter before", () => {
    expect(periodRange("quarter", new Date(2026, 7, 14), 1)).toEqual({
      from: "2026-04-01",
      to: "2026-06-30",
    });
  });

  it("gives the whole year before", () => {
    expect(periodRange("year", THURSDAY, 1)).toEqual({
      from: "2025-01-01",
      to: "2025-12-31",
    });
  });
});

describe("periodLabel", () => {
  it("names each kind of period", () => {
    expect(periodLabel("week", "2026-10-19")).toBe("Semaine du 19 octobre");
    expect(periodLabel("month", "2026-10-01")).toBe("Octobre 2026");
    expect(periodLabel("quarter", "2026-07-01")).toBe("T3 2026");
    expect(periodLabel("year", "2026-01-01")).toBe("2026");
  });
});

describe("formatDay", () => {
  it("formats an ISO date in French", () => {
    expect(formatDay("2026-10-01")).toBe("1 octobre");
  });
});
