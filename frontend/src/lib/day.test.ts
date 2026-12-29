import { describe, expect, it } from "vitest";

import {
  addDays,
  addMonths,
  addYears,
  dateOf,
  dayOf,
  daysBetween,
  daysFrom,
  endOfMonth,
  formatDay,
  formatInstant,
  formatTime,
  fromPickerDate,
  instantAt,
  isoWeek,
  minutesOfDay,
  isWeekend,
  monthOf,
  startOfMonth,
  startOfWeek,
  today,
  toPickerDate,
  weekday,
  yearOf,
} from "./day";

describe("dayOf", () => {
  it("reads an instant as a day of Paris, whatever the machine's zone", () => {
    // 00:30 in Paris is still the evening before in UTC.
    expect(dayOf("2026-10-12T22:30:00Z")).toBe("2026-10-13");
    expect(dayOf("2026-12-07T23:30:00Z")).toBe("2026-12-08");
    expect(dayOf("2026-12-07T22:59:00Z")).toBe("2026-12-07");
    expect(dayOf(new Date("2026-12-07T23:00:00Z"))).toBe("2026-12-08");
  });

  it("gives today in Paris", () => {
    expect(today(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
    expect(today()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("day arithmetic", () => {
  it("moves across months, years and clock changes", () => {
    expect(addDays("2026-10-24", 2)).toBe("2026-10-26");
    expect(addDays("2026-03-28", 2)).toBe("2026-03-30");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("gives the first day of another month", () => {
    expect(addMonths("2026-10-31", 1)).toBe("2026-11-01");
    expect(addMonths("2026-01-15", -1)).toBe("2025-12-01");
  });

  it("keeps the day a year away, February 29th becoming the 28th", () => {
    expect(addYears("2026-10-14", -1)).toBe("2025-10-14");
    expect(addYears("2028-02-29", -1)).toBe("2027-02-28");
  });

  it("knows the weekday and the bounds of weeks and months", () => {
    expect(weekday("2026-10-19")).toBe(0);
    expect(weekday("2026-10-25")).toBe(6);
    expect(isWeekend("2026-10-24")).toBe(true);
    expect(isWeekend("2026-10-23")).toBe(false);
    expect(startOfWeek("2026-10-25")).toBe("2026-10-19");
    expect(startOfMonth("2026-10-25")).toBe("2026-10-01");
    expect(endOfMonth("2028-02-10")).toBe("2028-02-29");
  });

  it("counts and lists days, bounds included", () => {
    expect(daysBetween("2026-10-30", "2026-11-02")).toBe(3);
    expect(daysFrom("2026-10-31", "2026-11-02")).toEqual([
      "2026-10-31",
      "2026-11-01",
      "2026-11-02",
    ]);
    expect(daysFrom("2026-11-02", "2026-11-01")).toEqual([]);
  });

  it("splits a day into numbers", () => {
    expect(yearOf("2026-10-05")).toBe(2026);
    expect(monthOf("2026-10-05")).toBe(9);
    expect(dateOf("2026-10-05")).toBe(5);
  });

  it("computes the ISO week number", () => {
    expect(isoWeek("2026-10-09")).toBe(41);
    expect(isoWeek("2026-01-01")).toBe(1);
    expect(isoWeek("2027-01-01")).toBe(53);
    expect(isoWeek("2024-12-30")).toBe(1);
  });
});

describe("formatting", () => {
  it("formats a day without any shift", () => {
    expect(formatDay("2026-10-01", { day: "numeric", month: "long" })).toBe(
      "1 octobre",
    );
    expect(formatDay("2026-10-19", { weekday: "long" })).toBe("lundi");
  });

  it("reads instants on the clock of Paris", () => {
    expect(formatTime("2026-10-12T22:30:00Z")).toBe("00:30");
    expect(formatTime("2026-07-01T06:32:00Z")).toBe("08:32");
    expect(formatInstant("2026-10-12T22:30:00Z", { weekday: "long" })).toBe(
      "mardi",
    );
    expect(minutesOfDay("2026-10-12T22:30:00Z")).toBe(30);
    expect(minutesOfDay("2026-07-01T06:32:00Z")).toBe(8 * 60 + 32);
  });
});

describe("instantAt", () => {
  it("gives the instant of a Paris wall time, in winter and summer", () => {
    expect(instantAt("2026-11-02")).toBe("2026-11-01T23:00:00.000Z");
    expect(instantAt("2026-07-01", "08:32")).toBe("2026-07-01T06:32:00.000Z");
  });

  it("handles the days the clocks change", () => {
    expect(instantAt("2026-03-29")).toBe("2026-03-28T23:00:00.000Z");
    expect(instantAt("2026-03-29", "12:00")).toBe("2026-03-29T10:00:00.000Z");
    expect(instantAt("2026-10-25")).toBe("2026-10-24T22:00:00.000Z");
    expect(instantAt("2026-10-25", "12:00")).toBe("2026-10-25T11:00:00.000Z");
  });
});

describe("calendar component", () => {
  it("round-trips a day through the picker's local dates", () => {
    const picked = toPickerDate("2026-10-31");
    expect(picked.getDate()).toBe(31);
    expect(fromPickerDate(picked)).toBe("2026-10-31");
    expect(fromPickerDate(new Date(2027, 0, 1, 23, 59))).toBe("2027-01-01");
  });
});
