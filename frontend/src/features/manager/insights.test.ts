import { describe, expect, it } from "vitest";

import type { Absence, Schedule } from "@/features/planning/types";

import type { Contract, TeamReport } from "./api";
import {
  attentionPoints,
  memberRows,
  monthRange,
  pendingRemote,
  rangeLabel,
  timelinePercent,
  timelineRows,
  weekRange,
} from "./insights";

const lucas = {
  id: "u1",
  email: "l@pb.fr",
  first_name: "Lucas",
  last_name: "Martin",
};
const ines = {
  id: "u2",
  email: "i@pb.fr",
  first_name: "Inès",
  last_name: "Benali",
};

const contract = (user: typeof lucas, weekly = "35.00"): Contract => ({
  id: `c-${user.id}`,
  user,
  weekly_hours: weekly,
  start_date: "2026-01-01",
  end_date: null,
});

const slot = (overrides: Partial<Schedule>): Schedule => ({
  id: "s1",
  user: lucas,
  date: "2026-10-22",
  planned_start: "09:00:00",
  planned_end: "17:00:00",
  type: "work",
  work_mode: "office",
  remote_status: "",
  created_by: "m1",
  created_at: "",
  updated_at: "",
  ...overrides,
});

const absence = (overrides: Partial<Absence>): Absence => ({
  id: "a1",
  user: ines,
  type: "paid_leave",
  start_date: "2026-10-14",
  end_date: "2026-10-15",
  ...overrides,
});

const report = (lucasHours: number, inesHours: number): TeamReport => ({
  team: { id: "t1", name: "Support" },
  date_from: "2026-10-12",
  date_to: "2026-10-18",
  daily_avg: 0,
  weekly_avg: 0,
  per_member: [
    { user: lucas, total_hours: lucasHours, daily_avg: 0, weekly_avg: 0 },
    { user: ines, total_hours: inesHours, daily_avg: 0, weekly_avg: 0 },
  ],
});

const WEEK = { from: "2026-10-12", to: "2026-10-18" };

describe("periods", () => {
  const thursday = new Date(2026, 9, 22);

  it("builds the current and the previous week, Monday to Sunday", () => {
    expect(weekRange(thursday)).toEqual({
      from: "2026-10-19",
      to: "2026-10-25",
    });
    expect(weekRange(thursday, -1)).toEqual(WEEK);
  });

  it("builds the month up to today and labels a range", () => {
    expect(monthRange(thursday)).toEqual({
      from: "2026-10-01",
      to: "2026-10-22",
    });
    expect(rangeLabel(WEEK)).toBe("12 oct. - 18 oct.");
    expect(rangeLabel({ from: "2026-10-12", to: "2026-10-12" })).toBe(
      "12 oct.",
    );
  });
});

describe("memberRows", () => {
  it("compares worked hours with the contract, without absence days", () => {
    // Lucas: 5 weekdays x 7 h = 35 h due. Inès: 2 days off, 3 x 7 h = 21 h due.
    const rows = memberRows(
      report(40, 21),
      [contract(lucas), contract(ines)],
      [absence({})],
      WEEK,
      "2026-10-22",
    );
    expect(rows).toEqual([
      { id: "u1", name: "Lucas Martin", worked: 40, due: 35, gap: 5 },
      { id: "u2", name: "Inès Benali", worked: 21, due: 21, gap: 0 },
    ]);
  });

  it("does not count future days nor people without contract", () => {
    // Today is Wednesday 14: Monday to Wednesday are due, 3 x 7 h = 21 h.
    const rows = memberRows(
      report(21, 5),
      [contract(lucas)],
      [],
      WEEK,
      "2026-10-14",
    );
    expect(rows[0].due).toBe(21);
    expect(rows[1]).toMatchObject({ due: null, gap: null });
  });
});

describe("attentionPoints", () => {
  it("lists missing clocks, gaps and returns, worst first", () => {
    const points = attentionPoints(
      [
        { id: "u1", name: "Lucas Martin", worked: 40, due: 35, gap: 5 },
        { id: "u2", name: "Inès Benali", worked: 0, due: 35, gap: -35 },
        { id: "u3", name: "Sarah Koné", worked: 30, due: 35, gap: -5 },
      ],
      [absence({ start_date: "2026-10-21", end_date: "2026-10-23" })],
      "2026-10-22",
    );
    expect(points.map((point) => point.title)).toEqual([
      "Inès Benali n'a aucun pointage",
      "Heures supplémentaires élevées",
      "Heures en dessous du contrat",
      "Retour d'absence",
    ]);
    expect(points[1].detail).toContain("+5 h 00");
    expect(points[3].detail).toBe("Inès Benali revient le lundi 26 octobre.");
  });
});

describe("timelineRows", () => {
  it("describes each member's day", () => {
    const sarah = {
      ...lucas,
      id: "u3",
      first_name: "Sarah",
      last_name: "Koné",
    };
    const rows = timelineRows(
      [lucas, ines, sarah],
      [
        slot({}),
        slot({
          id: "s2",
          user: sarah,
          work_mode: "remote",
          planned_start: "08:30:00",
        }),
      ],
      [absence({ start_date: "2026-10-20", end_date: "2026-10-23" })],
      "2026-10-22",
    );
    expect(rows.map((row) => [row.name, row.tone, row.status])).toEqual([
      ["Lucas Martin", "office", "Sur site · 09:00 - 17:00"],
      ["Inès Benali", "absent", "Absent jusqu'au 23 oct."],
      ["Sarah Koné", "remote", "Télétravail · 08:30 - 17:00"],
    ]);
    expect(rows[0].slots).toEqual([{ start: 540, end: 1020, remote: false }]);
  });

  it("says when nothing is planned and places times on the axis", () => {
    expect(timelineRows([lucas], [], [], "2026-10-22")[0].status).toBe(
      "Rien de prévu",
    );
    expect(timelinePercent(7 * 60)).toBe(0);
    expect(timelinePercent(20 * 60)).toBe(100);
    expect(timelinePercent(23 * 60)).toBe(100);
  });
});

describe("pendingRemote", () => {
  it("keeps the team's pending remote days, soonest first", () => {
    const later = slot({
      id: "r2",
      user: ines,
      date: "2026-10-30",
      work_mode: "remote",
      remote_status: "pending",
    });
    const sooner = slot({
      id: "r1",
      user: ines,
      date: "2026-10-23",
      work_mode: "remote",
      remote_status: "pending",
    });
    const approved = slot({
      id: "r3",
      user: ines,
      work_mode: "remote",
      remote_status: "approved",
    });
    const outsider = slot({
      id: "r4",
      user: { ...ines, id: "x" },
      work_mode: "remote",
      remote_status: "pending",
    });
    expect(
      pendingRemote([later, approved, outsider, sooner], new Set(["u2"])).map(
        (item) => item.id,
      ),
    ).toEqual(["r1", "r2"]);
  });
});
