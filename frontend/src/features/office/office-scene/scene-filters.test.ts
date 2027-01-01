import { describe, expect, it } from "vitest";

import { POLE_LABELS } from "@/features/users/types";

import type { Occupant } from "../office-model";
import {
  NO_FILTER,
  countFacets,
  headcountText,
  headcounts,
  isFiltering,
  matchingIds,
  statusGroupOf,
  toggled,
} from "./scene-filters";

const occupant = (id: string, extra: Partial<Occupant> = {}): Occupant => ({
  id,
  name: id,
  pole: POLE_LABELS.it,
  role: "employee",
  ...extra,
});

/** One person per case the filters must tell apart. */
const people: Occupant[] = [
  occupant("office", { status: "office" }),
  occupant("remote", { status: "remote", pending: true }),
  occupant("leave", { status: "leave" }),
  occupant("unavailable", { status: "unavailable" }),
  occupant("absent", { status: "absent", pole: POLE_LABELS.finance }),
  occupant("unknown", { status: undefined }),
  occupant("boss", { status: "office", role: "manager" }),
  occupant("admin", { status: "office", role: "admin", pole: "" }),
  occupant("hr", { status: "office", pole: POLE_LABELS.hr }),
  occupant("hr-boss", {
    status: "remote",
    pole: POLE_LABELS.hr,
    role: "manager",
  }),
];

const idsFor = (filter: Partial<typeof NO_FILTER>) => [
  ...(matchingIds(people, { ...NO_FILTER, ...filter }) ?? []),
];

describe("statusGroupOf", () => {
  it("keeps remote work apart from presence at the office", () => {
    expect(statusGroupOf("office")).toBe("present");
    expect(statusGroupOf("remote")).toBe("remote");
  });

  it("counts leave, unavailability and absence as absent", () => {
    expect(statusGroupOf("leave")).toBe("absent");
    expect(statusGroupOf("unavailable")).toBe("absent");
    expect(statusGroupOf("absent")).toBe("absent");
    expect(statusGroupOf("left")).toBe("absent");
    expect(statusGroupOf("off")).toBe("absent");
  });

  it("puts an unknown status in no group rather than guessing", () => {
    expect(statusGroupOf(undefined)).toBeNull();
  });
});

describe("matchingIds", () => {
  it("returns null without a filter, so that nobody is dimmed", () => {
    expect(matchingIds(people, NO_FILTER)).toBeNull();
  });

  it("finds the people of each status", () => {
    expect(idsFor({ status: "present" })).toEqual([
      "office",
      "boss",
      "admin",
      "hr",
    ]);
    expect(idsFor({ status: "remote" })).toEqual(["remote", "hr-boss"]);
    expect(idsFor({ status: "absent" })).toEqual([
      "leave",
      "unavailable",
      "absent",
    ]);
  });

  it("finds pending requests whatever the presence of the person", () => {
    expect(idsFor({ status: "pending" })).toEqual(["remote"]);
  });

  it("finds the people of each role", () => {
    expect(idsFor({ role: "manager" })).toEqual(["boss", "hr-boss"]);
    expect(idsFor({ role: "admin" })).toEqual(["admin"]);
  });

  it("finds HR by pole, a manager of that pole being both", () => {
    expect(idsFor({ role: "hr" })).toEqual(["hr", "hr-boss"]);
  });

  it("leaves HR staff out of the plain employees", () => {
    expect(idsFor({ role: "employee" })).not.toContain("hr");
    expect(idsFor({ role: "employee" })).toContain("office");
  });

  it("combines status, role and team", () => {
    expect(idsFor({ status: "remote", role: "manager" })).toEqual(["hr-boss"]);
    expect(idsFor({ status: "absent", team: "finance" })).toEqual(["absent"]);
    expect(idsFor({ team: "unassigned" })).toEqual(["admin"]);
  });

  it("returns an empty set, not null, when nobody matches", () => {
    const ids = matchingIds(people, { ...NO_FILTER, team: "operations" });
    expect(ids).not.toBeNull();
    expect(ids?.size).toBe(0);
  });
});

describe("countFacets", () => {
  it("counts everyone when no filter is active", () => {
    expect(countFacets(people, NO_FILTER)).toEqual({
      total: 10,
      matching: 10,
      status: { present: 4, remote: 2, absent: 3, pending: 1 },
      role: { manager: 2, admin: 1, hr: 2, employee: 6 },
    });
  });

  it("follows the role filter on the status counters, and the reverse", () => {
    const byRole = countFacets(people, { ...NO_FILTER, role: "manager" });
    expect(byRole.status).toEqual({
      present: 1,
      remote: 1,
      absent: 0,
      pending: 0,
    });
    const byStatus = countFacets(people, { ...NO_FILTER, status: "absent" });
    expect(byStatus.role).toEqual({ manager: 0, admin: 0, hr: 0, employee: 3 });
  });

  it("keeps the other choices of an active filter countable", () => {
    const counts = countFacets(people, { ...NO_FILTER, status: "present" });
    expect(counts.status).toEqual({
      present: 4,
      remote: 2,
      absent: 3,
      pending: 1,
    });
    expect(counts.matching).toBe(4);
  });

  it("restricts every counter to the chosen team", () => {
    const counts = countFacets(people, { ...NO_FILTER, team: "finance" });
    expect(counts.matching).toBe(1);
    expect(counts.status.absent).toBe(1);
    expect(counts.status.present).toBe(0);
  });

  it("counts zero everywhere when there is nobody", () => {
    expect(countFacets([], NO_FILTER)).toEqual({
      total: 0,
      matching: 0,
      status: { present: 0, remote: 0, absent: 0, pending: 0 },
      role: { manager: 0, admin: 0, hr: 0, employee: 0 },
    });
  });
});

describe("toggled", () => {
  it("activates a filter, then clears it on the second click", () => {
    const on = toggled(NO_FILTER, "status", "present");
    expect(on.status).toBe("present");
    expect(isFiltering(on)).toBe(true);
    expect(toggled(on, "status", "present")).toEqual(NO_FILTER);
  });

  it("replaces the active value and leaves the other filters alone", () => {
    const start = { ...NO_FILTER, status: "present", role: "admin" } as const;
    expect(toggled(start, "status", "absent")).toEqual({
      ...NO_FILTER,
      status: "absent",
      role: "admin",
    });
  });
});

describe("headcounts", () => {
  it("counts, per team, the people at the office among those who have a desk", () => {
    const counts = headcounts(people);
    expect(counts.it).toEqual({ present: 2, total: 6, unknown: 1, pending: 1 });
    expect(counts.hr).toEqual({ present: 1, total: 2, unknown: 0, pending: 0 });
    expect(counts.unassigned.total).toBe(1);
  });

  it("keeps a team with nobody, at zero", () => {
    expect(headcounts(people).operations).toEqual({
      present: 0,
      total: 0,
      unknown: 0,
      pending: 0,
    });
  });
});

describe("headcountText", () => {
  const count = (present: number, total: number, unknown = 0) =>
    headcountText({ present, total, unknown, pending: 0 }, "Équipe vide");

  it("reads as a sentence, in the singular when needed", () => {
    expect(count(4, 6)).toBe("4 au bureau sur 6 personnes");
    expect(count(0, 1)).toBe("0 au bureau sur 1 personne");
  });

  it("says when the team is empty or the presence unknown", () => {
    expect(count(0, 0)).toBe("Équipe vide");
    expect(count(0, 3, 3)).toBe("3 personnes, présence inconnue");
  });
});
