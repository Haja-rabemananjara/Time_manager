import { describe, expect, it } from "vitest";

import { POLE_LABELS, type Pole } from "@/features/users/types";

import { type Desk, occupantsOf } from "../office-model";
import type { PresenceStatus } from "../presence/types";
import { summarizeBuilding } from "./building-summary";
import { DEPARTMENTS, departmentIndexOfPole } from "./layout";

const seated = (
  index: number,
  name: string,
  pole: Pole | "",
  status?: PresenceStatus,
): Desk => ({
  id: `desk-${String(index + 1).padStart(2, "0")}`,
  index,
  occupant: {
    id: `user-${index}`,
    name,
    pole: pole ? POLE_LABELS[pole] : "",
    status,
  },
});
const free = (index: number): Desk => ({
  id: `desk-${String(index + 1).padStart(2, "0")}`,
  index,
  occupant: null,
});

describe("summarizeBuilding", () => {
  it("returns null for an unknown building", () => {
    expect(summarizeBuilding(99, [])).toBeNull();
  });

  it("describes the head office: one floor per pole, no common area", () => {
    const summary = summarizeBuilding(0, []);

    expect(summary?.floors.map((floor) => floor.label)).toEqual(
      DEPARTMENTS.map((d) => d.label),
    );
    expect(summary?.floors.map((floor) => floor.floor)).toEqual(
      DEPARTMENTS.map((_, index) => index + 1),
    );
    expect(summary?.floors.some((floor) => floor.isCommon)).toBe(false);
  });

  it("lists the occupants on their department's floor", () => {
    const desks = [
      seated(0, "Alice Martin", "it"),
      seated(1, "Bob Durand", "it"),
    ];
    const summary = summarizeBuilding(0, desks);
    const itFloor = summary?.floors[departmentIndexOfPole("it")];

    expect(itFloor?.occupants).toEqual(["Alice Martin", "Bob Durand"]);
    expect(summary?.occupantCount).toBe(2);
  });

  it("counts free seats over every floor", () => {
    const desks = [free(0), free(1), seated(2, "Carla Petit", "")];
    const summary = summarizeBuilding(0, desks);

    expect(summary?.floors[0].occupants).toEqual(["Carla Petit"]);
    expect(summary?.freeSeatCount).toBe(2);
  });

  it("counts only people clocked in at the office as present", () => {
    const desks = [
      seated(0, "Alice Martin", "it", "office"),
      seated(1, "Bob Durand", "it", "remote"),
      seated(2, "Carla Petit", "finance", "absent"),
      seated(3, "David Roux", "finance"),
    ];
    const summary = summarizeBuilding(0, desks);

    expect(summary?.floors[departmentIndexOfPole("it")].presentCount).toBe(1);
    expect(summary?.floors[departmentIndexOfPole("finance")].presentCount).toBe(
      0,
    );
    expect(summary?.presentCount).toBe(1);
  });

  it("counts the people the plan has no desk for", () => {
    const drawn = [seated(0, "Alice Martin", "it", "office")];
    const all = [...drawn, seated(1, "Zoé Roux", "it", "office")];
    const summary = summarizeBuilding(0, drawn, peopleCount(all));
    const itFloor = summary?.floors[departmentIndexOfPole("it")];

    expect(itFloor?.occupants).toEqual(["Alice Martin"]);
    expect(itFloor?.peopleCount).toBe(2);
    expect(summary?.presentCount).toBe(2);
  });

  it("reports an empty building without inventing occupants", () => {
    const summary = summarizeBuilding(0, []);

    expect(summary?.peopleCount).toBe(0);
    expect(summary?.presentCount).toBe(0);
    expect(summary?.floors.every((floor) => floor.occupants.length === 0)).toBe(
      true,
    );
  });
});
