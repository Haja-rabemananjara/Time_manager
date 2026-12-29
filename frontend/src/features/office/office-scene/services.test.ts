import { describe, expect, it } from "vitest";

import { POLE_LABELS, type Pole } from "@/features/users/types";

import { BUILDINGS } from "./buildings";
import {
  UNASSIGNED_FLOOR,
  UNASSIGNED_KEY,
  departmentIndexOfPole,
} from "./layout";
import {
  COMMON_KEY,
  SERVICE_TARGETS,
  findServiceTarget,
  isPoleKey,
} from "./services";

describe("SERVICE_TARGETS", () => {
  it("gives every pole a team service with its label", () => {
    for (const [pole, label] of Object.entries(POLE_LABELS)) {
      const target = findServiceTarget(pole as Pole);
      expect(target?.label).toBe(label);
      expect(target?.pole).toBe(pole);
    }
  });

  it("sends each pole to the floor of its department in the head office", () => {
    for (const pole of Object.keys(POLE_LABELS) as Pole[]) {
      expect(findServiceTarget(pole)).toMatchObject({
        building: 0,
        floor: departmentIndexOfPole(pole),
      });
    }
  });

  it("sends occupants without a pole to the ground floor", () => {
    expect(findServiceTarget(UNASSIGNED_KEY)).toMatchObject({
      building: 0,
      floor: UNASSIGNED_FLOOR,
    });
  });

  it("points every service at a real floor", () => {
    for (const target of SERVICE_TARGETS) {
      const spec = BUILDINGS[target.building];
      expect(spec).toBeDefined();
      expect(target.floor).toBeLessThan(spec!.floors);
    }
  });

  it("has no common area, since every floor hosts a department", () => {
    expect(findServiceTarget(COMMON_KEY)).toBeUndefined();
  });
});

describe("isPoleKey", () => {
  it("recognises poles and rejects the other services", () => {
    expect(isPoleKey("it")).toBe(true);
    expect(isPoleKey("unassigned")).toBe(false);
    expect(isPoleKey(COMMON_KEY)).toBe(false);
    expect(isPoleKey(null)).toBe(false);
  });
});
