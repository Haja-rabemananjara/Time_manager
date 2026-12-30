import { describe, expect, it } from "vitest";

import { POLE_LABELS, type Pole } from "@/features/users/types";

import { FLOOR_COUNT, type Desk } from "../office-model";
import {
  DEPARTMENTS,
  buildZones,
  departmentIndexOfPole,
  locateDesk,
} from "./layout";

const seated = (index: number, pole: Pole | ""): Desk => ({
  id: `desk-${String(index + 1).padStart(2, "0")}`,
  index,
  occupant: {
    id: `user-${index}`,
    name: `Personne ${index}`,
    pole: pole ? POLE_LABELS[pole] : "",
  },
});
const free = (index: number): Desk => ({
  id: `desk-${String(index + 1).padStart(2, "0")}`,
  index,
  occupant: null,
});

describe("DEPARTMENTS", () => {
  it("gives the head office one floor per pole, as the desk count expects", () => {
    expect(DEPARTMENTS).toHaveLength(Object.keys(POLE_LABELS).length);
    expect(DEPARTMENTS).toHaveLength(FLOOR_COUNT);
  });

  it("places every pole on exactly one floor", () => {
    for (const pole of Object.keys(POLE_LABELS) as Pole[]) {
      const floors = DEPARTMENTS.filter((department) =>
        department.poles.includes(pole),
      );
      expect(floors).toHaveLength(1);
      expect(departmentIndexOfPole(pole)).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("buildZones", () => {
  it("always returns one zone per floor, even with no desks", () => {
    const zones = buildZones([]);

    expect(zones.map((zone) => zone.key)).toEqual(
      DEPARTMENTS.map((d) => d.key),
    );
    expect(zones.every((zone) => zone.empty)).toBe(true);
  });

  it("seats each occupant on the floor of their pole's department", () => {
    const zones = buildZones([
      seated(0, "it"),
      seated(1, "finance"),
      seated(2, "hr"),
    ]);

    const floorOf = (index: number) =>
      zones.findIndex((zone) =>
        zone.desks.some((desk) => desk.index === index),
      );
    expect(floorOf(0)).toBe(departmentIndexOfPole("it"));
    expect(floorOf(1)).toBe(departmentIndexOfPole("finance"));
    expect(floorOf(2)).toBe(departmentIndexOfPole("hr"));
  });

  it("gives every pole a floor of its own", () => {
    const zones = buildZones([seated(0, "finance"), seated(1, "operations")]);

    expect(
      zones[departmentIndexOfPole("finance")].desks.map((desk) => desk.index),
    ).toEqual([0]);
    expect(
      zones[departmentIndexOfPole("operations")].desks.map(
        (desk) => desk.index,
      ),
    ).toEqual([1]);
  });

  it("seats occupants without a pole on the ground floor", () => {
    const zones = buildZones([seated(0, "")]);

    expect(zones[0].desks.map((desk) => desk.index)).toEqual([0]);
  });

  it("gives free desks to the emptiest floors, after the occupied ones", () => {
    const zones = buildZones([free(0), free(1), free(2), seated(3, "it")]);

    // IT (top floor) already has a desk, so the lower floors fill first.
    expect(zones.map((zone) => zone.desks.length)).toEqual([1, 1, 1, 0, 1]);
    expect(zones[departmentIndexOfPole("it")].desks[0].index).toBe(3);
  });

  it("flags a floor with nobody seated as empty, even when it has free desks", () => {
    const zones = buildZones([free(0), seated(1, "it")]);

    expect(zones[0].empty).toBe(true);
    expect(zones[departmentIndexOfPole("it")].empty).toBe(false);
  });
});

describe("locateDesk", () => {
  it("returns the floor and department where a desk is drawn", () => {
    const desks = [seated(0, "it"), free(1)];

    expect(locateDesk("desk-01", desks)).toEqual({
      floor: departmentIndexOfPole("it"),
      department: DEPARTMENTS[departmentIndexOfPole("it")],
    });
  });

  it("returns null for an unknown desk", () => {
    expect(locateDesk("desk-99", [])).toBeNull();
  });
});
