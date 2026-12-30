import { describe, expect, it } from "vitest";

import type { OpenClock } from "./hooks/use-clock";
import { punchMessage } from "./punch";

const clock = (changes: Partial<OpenClock>): OpenClock => ({
  id: "c1",
  clock_in: "2026-12-16T08:02:00Z",
  clock_out: null,
  work_mode: "office",
  status: "open",
  ...changes,
});

describe("punchMessage", () => {
  it("gives the arrival time in Paris", () => {
    expect(punchMessage(clock({}))).toBe("Arrivée enregistrée à 09:02.");
  });

  it("says when the day starts at home", () => {
    expect(punchMessage(clock({ work_mode: "remote" }))).toBe(
      "Arrivée enregistrée à 09:02 en télétravail.",
    );
  });

  it("warns when the day was meant to be off", () => {
    expect(punchMessage(clock({ day_off: true }))).toBe(
      "Arrivée enregistrée à 09:02. Une absence est prévue aujourd'hui : prévenez votre manager.",
    );
  });
  
  it("gives the departure time once clocked out", () => {
    expect(punchMessage(clock({ clock_out: "2026-12-16T16:45:00Z" }))).toBe(
      "Départ enregistré à 17:45.",
    );
  });
});
