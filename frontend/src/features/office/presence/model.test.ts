import { describe, expect, it } from "vitest";

import type { PresenceEntry, PresenceStatus } from "./types";
import {
  DEFAULT_FILTERS,
  filterPresence,
  formatClockTime,
  managerOptions,
  showsClockTimes,
  summarizePresence,
} from "./model";

function entry(
  id: string,
  status: PresenceStatus,
  overrides: Partial<PresenceEntry> = {},
): PresenceEntry {
  return {
    id,
    first_name: "Ada",
    last_name: "Lovelace",
    role: "employee",
    pole: "it",
    status,
    work_mode: null,
    arrival: null,
    departure: null,
    teams: [],
    managers: [],
    ...overrides,
  };
}

describe("summarizePresence", () => {
  it("counts every status and computes the presence rate from the entries", () => {
    const summary = summarizePresence([
      entry("1", "office"),
      entry("2", "remote"),
      entry("3", "absent"),
      entry("4", "leave"),
      entry("5", "unavailable"),
      entry("6", "left"),
      entry("7", "off"),
    ]);

    expect(summary.total).toBe(7);
    expect(summary.counts).toEqual({
      office: 1,
      remote: 1,
      absent: 1,
      leave: 1,
      unavailable: 1,
      left: 1,
      off: 1,
    });
    expect(summary.present).toBe(2);
    expect(summary.percent).toBe(29);
  });

  it("returns a zero rate when nobody is visible", () => {
    const summary = summarizePresence([]);
    expect(summary.total).toBe(0);
    expect(summary.percent).toBe(0);
  });
});

describe("filterPresence", () => {
  const people = [
    entry("1", "office", {
      first_name: "Éléonore",
      last_name: "Martin",
      pole: "hr",
      managers: ["Ada Lovelace"],
    }),
    entry("2", "absent", {
      first_name: "Louis",
      last_name: "Durand",
      pole: "finance",
      managers: ["Grace Hopper"],
    }),
    entry("3", "remote", {
      first_name: "Jeanne",
      last_name: "Bernard",
      pole: "hr",
      managers: ["Grace Hopper"],
    }),
  ];

  it("returns everyone when no filter is active", () => {
    expect(filterPresence(people, DEFAULT_FILTERS)).toHaveLength(3);
  });

  it("matches the name without regard to accents or case", () => {
    const result = filterPresence(people, {
      ...DEFAULT_FILTERS,
      query: "eleonore",
    });
    expect(result.map((p) => p.id)).toEqual(["1"]);
  });

  it("combines the department and manager filters", () => {
    const result = filterPresence(people, {
      ...DEFAULT_FILTERS,
      pole: "hr",
      manager: "Grace Hopper",
    });
    expect(result.map((p) => p.id)).toEqual(["3"]);
  });

  it("filters on status", () => {
    const result = filterPresence(people, {
      ...DEFAULT_FILTERS,
      status: "absent",
    });
    expect(result.map((p) => p.id)).toEqual(["2"]);
  });
});

describe("managerOptions", () => {
  it("lists each manager once, sorted", () => {
    const options = managerOptions([
      entry("1", "office", { managers: ["Grace Hopper"] }),
      entry("2", "office", { managers: ["Ada Lovelace", "Grace Hopper"] }),
      entry("3", "office", { managers: [] }),
    ]);
    expect(options).toEqual(["Ada Lovelace", "Grace Hopper"]);
  });
});

describe("clock times", () => {
  it("are read on the clock of Paris, whatever the computer's zone", () => {
    // The tests run in UTC: 07:30 UTC is 08:30 in Paris in winter.
    expect(formatClockTime("2026-12-21T07:30:00Z")).toBe("08:30");
    expect(formatClockTime(null)).toBe("—");
  });

  it("are shown at work and after a clock-out, never for an absence", () => {
    expect(showsClockTimes("office")).toBe(true);
    expect(showsClockTimes("remote")).toBe(true);
    expect(showsClockTimes("left")).toBe(true);
    expect(showsClockTimes("unavailable")).toBe(false);
    expect(showsClockTimes("leave")).toBe(false);
  });
});
