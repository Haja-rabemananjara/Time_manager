import { describe, expect, it } from "vitest";

import type { Absence, Schedule } from "./types";
import {
  absenceOn,
  canBeRemote,
  dayLabels,
  plannedMinutes,
  shortTime,
  slotMinutes,
  slotsOn,
  weekDays,
  weekRangeLabel,
} from "./week";

const user = { id: "u1", email: "a@b.fr", first_name: "Ana", last_name: "B" };

describe("canBeRemote", () => {
  it.each([
    ["2026-10-19", false], // yesterday
    ["2026-10-20", true],
    ["2026-10-23", true],
    ["2026-10-24", false], // Saturday
    ["2026-10-25", false],
  ])("%s, seen on Tuesday 20 October: %s", (day, expected) => {
    expect(canBeRemote(day, "2026-10-20")).toBe(expected);
  });

  it("refuses a public holiday, as the server does", () => {
    expect(canBeRemote("2027-05-06", "2027-05-03")).toBe(false); // Ascension
    expect(canBeRemote("2027-05-07", "2027-05-03")).toBe(true);
  });
});

function slot(partial: Partial<Schedule>): Schedule {
  return {
    id: "s1",
    user,
    date: "2026-10-19",
    planned_start: "09:00:00",
    planned_end: "17:00:00",
    type: "work",
    work_mode: "office",
    remote_status: "",
    created_by: "m1",
    created_at: "",
    updated_at: "",
    ...partial,
  };
}

describe("week helpers", () => {
  it("lists the 7 days of the week", () => {
    const days = weekDays("2026-10-26");
    expect(days).toHaveLength(7);
    expect(days[0]).toBe("2026-10-26");
    expect(days[6]).toBe("2026-11-01");
  });

  it("writes the week range in French", () => {
    expect(weekRangeLabel("2026-10-19")).toBe("19 au 25 octobre 2026");
    expect(weekRangeLabel("2026-10-26")).toBe("26 octobre au 1 novembre 2026");
  });

  it("gives short labels for the column headers", () => {
    const labels = dayLabels("2026-10-19");
    expect(labels.weekday).toBe("lun");
    expect(labels.number).toBe("19");
    expect(labels.long).toBe("lundi 19 octobre");
  });

  it("counts minutes and only work slots", () => {
    expect(shortTime("08:30:00")).toBe("08:30");
    expect(slotMinutes("09:00", "17:30")).toBe(510);
    expect(slotMinutes("17:00", "09:00")).toBe(0);
    expect(
      plannedMinutes([
        slot({}),
        slot({ id: "s2", type: "training" }),
        slot({ id: "s3", planned_start: "18:00:00", planned_end: "19:00:00" }),
      ]),
    ).toBe(540);
  });

  it("does not count a work slot on a public holiday", () => {
    expect(
      plannedMinutes([
        slot({ date: "2026-12-31" }),
        slot({ id: "s2", date: "2027-01-01" }),
      ]),
    ).toBe(480);
  });

  it("picks the slots of a day and a person, in time order", () => {
    const slots = [
      slot({ id: "late", planned_start: "14:00:00", planned_end: "18:00:00" }),
      slot({ id: "early", planned_start: "08:00:00", planned_end: "12:00:00" }),
      slot({ id: "other-day", date: "2026-10-20" }),
      slot({ id: "other-user", user: { ...user, id: "u2" } }),
    ];
    const monday = "2026-10-19";
    expect(slotsOn(slots, monday, "u1").map((s) => s.id)).toEqual([
      "early",
      "late",
    ]);
    expect(slotsOn(slots, monday)).toHaveLength(3);
  });

  it("finds the absence covering a day, end date included", () => {
    const absences: Absence[] = [
      {
        id: "a1",
        user,
        type: "paid_leave",
        start_date: "2026-10-19",
        end_date: "2026-10-21",
      },
    ];
    expect(absenceOn(absences, "2026-10-21", "u1")?.id).toBe("a1");
    expect(absenceOn(absences, "2026-10-22", "u1")).toBeUndefined();
    expect(absenceOn(absences, "2026-10-20", "u2")).toBeUndefined();
    expect(absenceOn(absences, "2026-10-20")?.id).toBe("a1");
  });
});
