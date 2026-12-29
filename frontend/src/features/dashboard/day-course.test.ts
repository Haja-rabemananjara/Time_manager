import { describe, expect, it } from "vitest";

import type { Schedule } from "@/features/planning/types";

import { describeCourse, formatClock } from "./day-course";
import type { OpenClock } from "./hooks/use-clock";

const TODAY = "2026-12-16";
/** 12:00 in Paris (UTC+1 in December). */
const NOON = new Date("2026-12-16T11:00:00Z");

const slot = (overrides: Partial<Schedule> = {}): Schedule =>
  ({
    id: "s1",
    date: TODAY,
    planned_start: "09:00:00",
    planned_end: "17:00:00",
    type: "work",
    work_mode: "office",
    remote_status: "",
    ...overrides,
  }) as Schedule;

const clock = (
  clock_in: string,
  clock_out: string | null = null,
): OpenClock => ({
  id: clock_in,
  clock_in,
  clock_out,
  work_mode: "office",
  status: "ok",
});

describe("formatClock", () => {
  it("writes whole hours alone and pads the minutes", () => {
    expect(formatClock(9 * 60)).toBe("9 h");
    expect(formatClock(8 * 60 + 5)).toBe("8 h 05");
  });
});

describe("describeCourse", () => {
  it("draws today's planned hours with the sun at the right place", () => {
    const course = describeCourse(TODAY, NOON, [slot()], []);
    expect(course).toMatchObject({ start: 540, end: 1020, planned: true });
    expect(course?.now).toBeCloseTo(3 / 8);
    expect(course?.caption).toBe("Pas encore pointé · Fin prévue à 17 h");
  });

  it("falls back on the usual day when nothing is planned", () => {
    const course = describeCourse(TODAY, NOON, [], []);
    expect(course).toMatchObject({ start: 480, end: 1080, planned: false });
  });

  it("spans every work slot of the day", () => {
    const course = describeCourse(
      TODAY,
      NOON,
      [
        slot({ planned_end: "12:00:00" }),
        slot({ id: "s2", planned_start: "13:30:00", planned_end: "18:30:00" }),
        slot({ id: "s3", date: "2026-12-17", planned_start: "06:00:00" }),
      ],
      [],
    );
    expect(course).toMatchObject({ start: 540, end: 1110 });
  });

  it("shows nothing on a day off", () => {
    expect(
      describeCourse(TODAY, NOON, [slot({ type: "leave" })], []),
    ).toBeNull();
  });

  it("announces the start before the day begins", () => {
    const early = new Date("2026-12-16T06:30:00Z");
    expect(describeCourse(TODAY, early, [slot()], [])?.caption).toBe(
      "Début prévu à 9 h · Fin prévue à 17 h",
    );
  });

  it("draws the times clocked in, the open one running until now", () => {
    const course = describeCourse(
      TODAY,
      NOON,
      [slot()],
      [
        clock("2026-12-16T09:30:00Z"),
        clock("2026-12-16T07:42:00Z", "2026-12-16T10:00:00Z"),
        clock("2026-12-15T08:00:00Z", "2026-12-15T16:00:00Z"),
      ],
    );
    expect(course?.worked).toHaveLength(2);
    expect(course?.arrival).toBe(0);
    expect(course?.workedMinutes).toBe(138 + 90);
    expect(course?.caption).toBe(
      "Arrivée à 8 h 42 · Fin prévue à 17 h · 3 h 48 pointées",
    );
  });

  it("says the day is over once past the end", () => {
    const evening = new Date("2026-12-16T17:30:00Z");
    const course = describeCourse(
      TODAY,
      evening,
      [slot()],
      [clock("2026-12-16T08:00:00Z", "2026-12-16T16:00:00Z")],
    );
    expect(course?.now).toBe(1);
    expect(course?.caption).toBe(
      "Arrivée à 9 h · Journée terminée · 8 h pointées",
    );
  });
});
