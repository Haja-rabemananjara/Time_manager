import { describe, expect, it } from "vitest";

import { describeDay } from "./day-progress";

/** Paris time, two hours ahead of UTC in October. */
const at = (hours: number, minutes = 0) =>
  new Date(Date.UTC(2026, 9, 15, hours - 2, minutes));

describe("describeDay", () => {
  it("announces the start before the working day", () => {
    expect(describeDay(at(7), 8, 18)).toEqual({
      ratio: 0,
      caption: "La journée commence à 8 h",
    });
  });

  it("shows elapsed and remaining time during the day", () => {
    const { ratio, caption } = describeDay(at(13, 30), 8, 18);
    expect(ratio).toBeCloseTo(0.55);
    expect(caption).toBe("5 h 30 écoulées · 4 h 30 restantes");
  });

  it("uses minutes only under one hour", () => {
    expect(describeDay(at(8, 20), 8, 18).caption).toBe(
      "20 min écoulées · 9 h 40 restantes",
    );
  });

  it("closes the day after the end hour", () => {
    expect(describeDay(at(19), 8, 18)).toEqual({
      ratio: 1,
      caption: "Journée terminée, à demain",
    });
  });
});
