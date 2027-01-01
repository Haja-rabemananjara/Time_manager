import { describe, expect, it } from "vitest";

import { POLE_LABELS, type Pole } from "@/features/users/types";

import type { Desk } from "../office-model";
import { DESKS_PER_FLOOR } from "../office-model";
import { BUILDINGS } from "./buildings";
import { CHAIR_SIZE, DESK_TOP_SIZE, planFloor } from "./floor-plan";
import { buildZones, departmentIndexOfPole } from "./layout";

const WIDTH = 24;

const desk = (index: number, pole?: Pole | ""): Desk => ({
  id: `desk-${index}`,
  index,
  occupant:
    pole === undefined
      ? null
      : { id: `p${index}`, name: `P${index}`, pole: pole && POLE_LABELS[pole] },
});

const plan = (poles: (Pole | "" | undefined)[], floorOf: Pole) =>
  planFloor(
    buildZones(poles.map((pole, index) => desk(index, pole)))[
      departmentIndexOfPole(floorOf)
    ],
    WIDTH,
  );

describe("planFloor", () => {
  it("keeps an area for the team of the floor, even an empty one", () => {
    const { areas } = plan(["hr"], "finance");
    expect(areas.map((area) => area.team)).toEqual(["finance"]);
    expect(areas[0].headcount.total).toBe(0);
  });

  it("adds an area for the people without a pole only when there are some", () => {
    expect(plan(["hr"], "hr").areas.map((area) => area.team)).toEqual(["hr"]);
    expect(plan(["hr", ""], "hr").areas.map((area) => area.team)).toEqual([
      "hr",
      "unassigned",
    ]);
  });

  it("lays the areas side by side, without overlap, inside the building", () => {
    const { areas } = plan(["hr", "hr", "hr", "customer_service", ""], "hr");
    areas.forEach((area, index) => {
      expect(area.centre - area.width / 2).toBeGreaterThanOrEqual(-WIDTH / 2);
      expect(area.centre + area.width / 2).toBeLessThanOrEqual(WIDTH / 2);
      const next = areas[index + 1];
      if (next)
        expect(area.centre + area.width / 2).toBeLessThanOrEqual(
          next.centre - next.width / 2 + 1e-6,
        );
    });
  });

  it("seats people inside the area of their team", () => {
    const { areas, spots } = plan(
      ["finance", "operations", "finance", undefined, undefined, undefined],
      "finance",
    );
    for (const spot of spots) {
      const pole = spot.desk.occupant?.pole;
      if (!pole) continue;
      const area = areas.find((candidate) => candidate.label === pole)!;
      expect(Math.abs(spot.x - area.centre)).toBeLessThan(area.width / 2);
    }
  });

  it("draws every desk of the floor once, with free space between them", () => {
    const poles = Array.from({ length: 12 }, (_, index) =>
      index < 9 ? "finance" : index < 11 ? "operations" : undefined,
    ) as (Pole | undefined)[];
    const { spots } = plan(poles, "finance");
    expect(new Set(spots.map((spot) => spot.desk.id)).size).toBe(spots.length);
    for (const a of spots)
      for (const b of spots) {
        if (a === b) continue;
        const clearX = Math.abs(a.x - b.x) >= DESK_TOP_SIZE.x + CHAIR_SIZE;
        const clearZ = Math.abs(a.z - b.z) >= DESK_TOP_SIZE.z + 2 * CHAIR_SIZE;
        expect(clearX || clearZ).toBe(true);
      }
  });

  it("fits a full floor in the head office, with free space between desks", () => {
    const poles = Array.from(
      { length: DESKS_PER_FLOOR },
      () => "finance",
    ) as Pole[];
    const zone = buildZones(poles.map((pole, index) => desk(index, pole)))[
      departmentIndexOfPole("finance")
    ];
    const { spots } = planFloor(zone, BUILDINGS[0].width);
    expect(spots).toHaveLength(DESKS_PER_FLOOR);
    for (const a of spots)
      for (const b of spots) {
        if (a === b) continue;
        const clearX = Math.abs(a.x - b.x) >= DESK_TOP_SIZE.x + CHAIR_SIZE;
        const clearZ = Math.abs(a.z - b.z) >= DESK_TOP_SIZE.z + 2 * CHAIR_SIZE;
        expect(clearX || clearZ).toBe(true);
      }
  });
});
