import { describe, expect, it } from "vitest";

import type { ReportPerson, TeamReport, WeekHours } from "./api";
import type { Breakdown, CollaboratorRow } from "./breakdown";
import {
  absenceReasons,
  collaboratorRows,
  directionCompletion,
  members,
  sitePresence,
  timeSplit,
  overtimeLeaders,
  teamShares,
  toCsv,
  weeklyTotals,
} from "./breakdown";

const lucas: ReportPerson = {
  id: "u1",
  email: "l@pb.fr",
  first_name: "Lucas",
  last_name: "Martin",
  pole: "it",
};
const ines: ReportPerson = {
  id: "u2",
  email: "i@pb.fr",
  first_name: "Inès",
  last_name: "Benali",
  pole: "finance",
};

const team = (
  id: string,
  name: string,
  people: [ReportPerson, number, number | null, WeekHours[]?][],
): TeamReport => ({
  team: { id, name },
  date_from: "2026-10-12",
  date_to: "2026-10-18",
  daily_avg: 0,
  weekly_avg: 0,
  per_member: people.map(([user, total_hours, due_hours, weeks]) => ({
    user,
    total_hours,
    daily_avg: 0,
    weekly_avg: 0,
    late_count: 0,
    due_hours,
    gap_hours: due_hours === null ? null : total_hours - due_hours,
    weeks: weeks ?? [{ week_start: "2026-10-12", hours: total_hours }],
  })),
});

function slot(
  user: ReportPerson,
  date: string,
  work_mode: "office" | "remote",
  remote_status: "" | "pending" | "rejected",
) {
  return {
    id: `${user.id}-${date}`,
    user,
    date,
    planned_start: "09:00:00",
    planned_end: "17:00:00",
    type: "work" as const,
    work_mode,
    remote_status,
    created_by: "m1",
    created_at: "",
    updated_at: "",
  };
}

const DATA: Breakdown = {
  reports: [
    team("t1", "Support", [[lucas, 40, 35]]),
    team("t2", "Finance", [
      [
        ines,
        14,
        21,
        [
          { week_start: "2026-10-12", hours: 14 },
          { week_start: "2026-10-19", hours: 7 },
        ],
      ],
    ]),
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
  schedules: [
    slot(lucas, "2026-10-13", "office", ""),
    slot(lucas, "2026-10-14", "remote", "pending"),
    slot(ines, "2026-10-14", "remote", "rejected"),
  ],
  directions: { u1: { id: "it", name: "IT" } },
};

const WEEK = { from: "2026-10-12", to: "2026-10-18" };

describe("collaboratorRows", () => {
  it("passes on the hours the server owes and counts the absence days", () => {
    const [lucasRow, inesRow] = collaboratorRows(DATA, WEEK);
    expect(lucasRow).toMatchObject({
      teamName: "Support",
      due: 35,
      overtime: 5,
      late: 0,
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

  it("leaves the contract figures empty for somebody without one", () => {
    const data = {
      ...DATA,
      reports: [team("t1", "Support", [[lucas, 40, null]])],
    };
    expect(collaboratorRows(data, WEEK)[0]).toMatchObject({
      due: null,
      ratio: null,
      overtime: null,
    });
  });

  it("reports the late arrivals counted by the server", () => {
    const data = {
      ...DATA,
      reports: [team("t1", "Support", [[lucas, 40, 35]])],
    };
    data.reports[0].per_member[0] = {
      ...data.reports[0].per_member[0],
      late_count: 3,
    };
    expect(collaboratorRows(data, WEEK)[0].late).toBe(3);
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
      members(DATA),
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
      members(DATA),
      new Set(["u1"]),
      WEEK,
      "2026-10-22",
    );
    expect(weeks.map((week) => week.hours)).toEqual([40]);
  });

  it("plans the contract hours of the days of each week", () => {
    const weeks = weeklyTotals(
      members(DATA),
      null,
      { from: "2026-10-12", to: "2026-10-22" },
      "2026-10-22",
      DATA.contracts,
    );
    // Two 35 h contracts: a full week, then Monday to Thursday.
    expect(weeks.map((week) => week.planned)).toEqual([70, 56]);
  });

  it("plans nothing without contract", () => {
    const weeks = weeklyTotals(members(DATA), null, WEEK, "2026-10-22");
    expect(weeks[0].planned).toBeNull();
  });
});

describe("timeSplit", () => {
  it("shares the planned days between site, remote and absences", () => {
    // Site: Lucas on the 13th, Inès whose remote day was refused.
    // Remote: Lucas on the 14th. Absent: Inès on the 15th and 16th.
    expect(timeSplit(DATA.schedules, DATA.absences, null, WEEK)).toEqual({
      onSite: 2 / 5,
      remote: 1 / 5,
      absent: 2 / 5,
    });
  });

  it("keeps only the chosen people and is null when nothing is planned", () => {
    expect(
      timeSplit(DATA.schedules, DATA.absences, new Set(["u1"]), WEEK),
    ).toEqual({ onSite: 1 / 2, remote: 1 / 2, absent: 0 });
    expect(timeSplit([], [], null, WEEK)).toBeNull();
  });
});

describe("toCsv", () => {
  it("writes an Excel-friendly table", () => {
    const csv = toCsv(collaboratorRows(DATA, WEEK));
    expect(csv.split("\n")).toEqual([
      "Collaborateur;Équipe;Heures réalisées;Heures dues;Contrat (%);Heures sup;Retards;Absences (j)",
      "Lucas Martin;Support;40,00;35,00;114;5,00;0;0",
      "Inès Benali;Finance;14,00;21,00;67;0,00;0;2",
    ]);
  });
});

describe("absenceReasons", () => {
  const absence = (type: string, start_date: string, end_date: string) => ({
    id: `${type}-${start_date}`,
    user: lucas,
    type,
    start_date,
    end_date,
  });

  it("counts the weekdays of each reason inside the period", () => {
    const reasons = absenceReasons(
      [
        // Friday to Monday: the weekend does not count.
        absence("paid_leave", "2026-10-16", "2026-10-19"),
        absence("rtt", "2026-10-14", "2026-10-14"),
        // Outside the period.
        absence("rtt", "2026-11-02", "2026-11-03"),
      ],
      { from: "2026-10-12", to: "2026-10-25" },
    );

    expect(reasons).toEqual([
      { type: "paid_leave", days: 2, share: 2 / 3 },
      { type: "rtt", days: 1, share: 1 / 3 },
    ]);
  });

  it("is empty without absences", () => {
    expect(
      absenceReasons([], { from: "2026-10-12", to: "2026-10-18" }),
    ).toEqual([]);
  });
});

describe("overtimeLeaders", () => {
  const row = (id: string, name: string, overtime: number | null) =>
    ({ id, name, email: `${id}@pb.fr`, overtime }) as CollaboratorRow;

  it("keeps the people above their contract, most overtime first, once each", () => {
    const leaders = overtimeLeaders([
      row("u1", "Lucas Martin", 2),
      row("u2", "Inès Benali", 5.5),
      row("u1", "Lucas Martin", 2),
      row("u3", "", 1),
      row("u4", "Sans contrat", null),
      row("u5", "À l'heure", 0),
    ]);

    expect(leaders).toEqual([
      { id: "u2", name: "Inès Benali", hours: 5.5 },
      { id: "u1", name: "Lucas Martin", hours: 2 },
      { id: "u3", name: "u3@pb.fr", hours: 1 },
    ]);
  });
});

describe("directions", () => {
  const ORDER = ["it", "finance"];

  it("computes the completion of each direction, people without one last", () => {
    const rows = collaboratorRows(DATA, WEEK);
    const result = directionCompletion(DATA, rows, ORDER);

    expect(result.map(({ id, name }) => [id, name])).toEqual([
      ["it", "IT"],
      ["none", "Sans direction"],
    ]);
    // Lucas worked 40 h for 35 h due.
    expect(result[0].ratio).toBeCloseTo(40 / 35);
  });

  it("shares the slots on site per weekday", () => {
    const result = sitePresence(DATA, null, WEEK, ORDER);

    // Lucas (IT): on site on Tuesday, remote on Wednesday.
    expect(result[0]).toEqual({
      id: "it",
      name: "IT",
      days: [null, 1, 0, null, null],
    });
    // Inès: her remote day was refused, so she is on site.
    expect(result[1].days[2]).toBe(1);
  });
});
