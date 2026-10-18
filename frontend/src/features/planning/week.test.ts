import { describe, expect, it } from "vitest";

import type { Absence, Schedule } from "./types";
import {
  absenceOn,
  addDays,
  dayLabels,
  plannedMinutes,
  shortTime,
  slotMinutes,
  slotsOn,
  startOfWeek,
  weekDays,
  weekRangeLabel,
} from "./week";

const user = { id: "u1", email: "a@b.fr", first_name: "Ana", last_name: "B" };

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
  it("finds the Monday of any day, Sunday included", () => {
    expect(startOfWeek(new Date(2026, 9, 21)).getDate()).toBe(19);
    expect(startOfWeek(new Date(2026, 9, 25)).getDate()).toBe(19);
    expect(startOfWeek(new Date(2026, 9, 19)).getDate()).toBe(19);
  });

  it("lists the 7 days of the week", () => {
    const days = weekDays(new Date(2026, 9, 19));
    expect(days).toHaveLength(7);
    expect(days[6].getDate()).toBe(25);
    expect(addDays(days[6], 1).getMonth()).toBe(9);
  });

  it("writes the week range in French", () => {
    expect(weekRangeLabel(new Date(2026, 9, 19))).toBe("19 au 25 octobre 2026");
    expect(weekRangeLabel(new Date(2026, 9, 26))).toBe(
      "26 octobre au 1 novembre 2026",
    );
  });

  it("gives short labels for the column headers", () => {
    const labels = dayLabels(new Date(2026, 9, 19));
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

  it("picks the slots of a day and a person, in time order", () => {
    const slots = [
      slot({ id: "late", planned_start: "14:00:00", planned_end: "18:00:00" }),
      slot({ id: "early", planned_start: "08:00:00", planned_end: "12:00:00" }),
      slot({ id: "other-day", date: "2026-10-20" }),
      slot({ id: "other-user", user: { ...user, id: "u2" } }),
    ];
    const monday = new Date(2026, 9, 19);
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
    expect(absenceOn(absences, new Date(2026, 9, 21), "u1")?.id).toBe("a1");
    expect(absenceOn(absences, new Date(2026, 9, 22), "u1")).toBeUndefined();
    expect(absenceOn(absences, new Date(2026, 9, 20), "u2")).toBeUndefined();
    expect(absenceOn(absences, new Date(2026, 9, 20))?.id).toBe("a1");
  });
});
