import { describe, expect, it } from "vitest";

import type { TeamReport } from "./api";
import type { Breakdown } from "./breakdown";
import { collaboratorRows, teamShares, toCsv, weeklyTotals } from "./breakdown";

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

const team = (
  id: string,
  name: string,
  members: [typeof lucas, number][],
): TeamReport => ({
  team: { id, name },
  date_from: "2026-10-12",
  date_to: "2026-10-18",
  daily_avg: 0,
  weekly_avg: 0,
  per_member: members.map(([user, total_hours]) => ({
    user,
    total_hours,
    daily_avg: 0,
    weekly_avg: 0,
  })),
});

const DATA: Breakdown = {
  reports: [
    team("t1", "Support", [[lucas, 40]]),
    team("t2", "Finance", [[ines, 14]]),
  ],
  employees: [
    {
      user: lucas,
      total_hours: 40,
      weeks: [{ week_start: "2026-10-12", hours: 40 }],
    },
    {
      user: ines,
      total_hours: 21,
      weeks: [
        { week_start: "2026-10-12", hours: 14 },
        { week_start: "2026-10-19", hours: 7 },
      ],
    },
  ],
  contracts: [lucas, ines].map((user) => ({
    id: `c-${user.id}`,
    user,
    weekly_hours: "35.00",
    start_date: "2026-01-01",
    end_date: null,
  })),
  absences: [
    {
      id: "a1",
      user: ines,
      type: "paid_leave",
      start_date: "2026-10-15",
      end_date: "2026-10-16",
    },
  ],
};

const WEEK = { from: "2026-10-12", to: "2026-10-18" };

describe("collaboratorRows", () => {
  it("compares worked hours with the contract, absences left out", () => {
    // Lucas: 5 x 7 h = 35 h due, 40 h worked, 5 h over.
    // Inès: 2 days off, 3 x 7 h = 21 h due, 14 h worked (67 %).
    const [lucasRow, inesRow] = collaboratorRows(DATA, WEEK, "2026-10-22");
    expect(lucasRow).toMatchObject({
      teamName: "Support",
      due: 35,
      overtime: 5,
      late: null,
      absenceDays: 0,
    });
    expect(inesRow).toMatchObject({
      teamName: "Finance",
      due: 21,
      overtime: 0,
      absenceDays: 2,
    });
    expect(inesRow.ratio).toBeCloseTo(0.667, 2);
  });

  it("uses late_count when the backend sends it", () => {
    const data = { ...DATA, reports: [team("t1", "Support", [[lucas, 40]])] };
    data.reports[0].per_member[0] = {
      ...data.reports[0].per_member[0],
      late_count: 3,
    };
    expect(collaboratorRows(data, WEEK, "2026-10-22")[0].late).toBe(3);
  });
});

describe("teamShares", () => {
  it("gives each team its hours and share, biggest first", () => {
    expect(teamShares(DATA.reports)).toEqual([
      { id: "t1", name: "Support", hours: 40, share: 40 / 54 },
      { id: "t2", name: "Finance", hours: 14, share: 14 / 54 },
    ]);
  });
});

describe("weeklyTotals", () => {
  it("adds up the weeks and marks the ones cut short", () => {
    const weeks = weeklyTotals(
      DATA.employees,
      null,
      { from: "2026-10-12", to: "2026-10-22" },
      "2026-10-22",
    );
    expect(
      weeks.map(({ label, range, hours, partial }) => [
        label,
        range,
        hours,
        partial,
      ]),
    ).toEqual([
      ["Sem. 42", "12 oct. - 18 oct.", 54, false],
      ["Sem. 43", "19 oct. - 22 oct.", 7, true],
    ]);
  });

  it("keeps only the chosen people", () => {
    const weeks = weeklyTotals(
      DATA.employees,
      new Set(["u1"]),
      WEEK,
      "2026-10-22",
    );
    expect(weeks.map((week) => week.hours)).toEqual([40]);
  });
});

describe("toCsv", () => {
  it("writes an Excel-friendly table", () => {
    const csv = toCsv(collaboratorRows(DATA, WEEK, "2026-10-22"));
    expect(csv.split("\n")).toEqual([
      "Collaborateur;Équipe;Heures réalisées;Heures dues;Contrat (%);Heures sup;Retards;Absences (j)",
      "Lucas Martin;Support;40,00;35,00;114;5,00;;0",
      "Inès Benali;Finance;14,00;21,00;67;0,00;;2",
    ]);
  });
});
