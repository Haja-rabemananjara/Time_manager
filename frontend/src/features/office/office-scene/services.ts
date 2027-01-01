import { POLE_LABELS, type Pole } from "@/features/users/types";

import { BUILDINGS, FLOOR_SLOTS } from "./buildings";
import {
  UNASSIGNED_FLOOR,
  UNASSIGNED_KEY,
  departmentIndexOfPole,
} from "./layout";

/** Key of the common area: the floor of the office that no team occupies. */
export const COMMON_KEY = "common";

export type ServiceKey = Pole | typeof UNASSIGNED_KEY | typeof COMMON_KEY;

/** A place the navigation can go to: one floor of one building. */
export type ServiceTarget = {
  key: ServiceKey;
  label: string;
  /** Index in BUILDINGS. */
  building: number;
  /** Floor index inside that building, ground floor being 0. */
  floor: number;
  /** The pole when the service is a team, null otherwise. */
  pole: Pole | null;
};

/**
 * Navigation targets: each pole leads to the floor of its department (zone i
 * sits on FLOOR_SLOTS[i], see layout.buildZones), so two poles of the same
 * department share a floor. Occupants without a pole sit on the ground floor.
 * A common area is appended only if some floor hosts no department.
 */
function buildServiceTargets(): ServiceTarget[] {
  const teams: {
    key: ServiceKey;
    label: string;
    pole: Pole | null;
    zone: number;
  }[] = [
    ...(Object.entries(POLE_LABELS) as [Pole, string][]).map(
      ([pole, label]) => ({
        key: pole,
        label,
        pole,
        zone: departmentIndexOfPole(pole),
      }),
    ),
    {
      key: UNASSIGNED_KEY,
      label: "Sans pôle",
      pole: null,
      zone: UNASSIGNED_FLOOR,
    },
  ];

  const targets: ServiceTarget[] = teams.flatMap(({ zone, ...team }) => {
    const slot = FLOOR_SLOTS[zone];
    return slot
      ? [{ ...team, building: slot.building, floor: slot.floor }]
      : [];
  });

  const common = BUILDINGS.flatMap((spec, building) =>
    Array.from({ length: spec.floors }, (_, floor) => ({ building, floor })),
  ).find(
    ({ building, floor }) =>
      !FLOOR_SLOTS.some(
        (slot) => slot.building === building && slot.floor === floor,
      ),
  );

  if (common) {
    targets.push({
      key: COMMON_KEY,
      label: "Espace commun",
      building: common.building,
      floor: common.floor,
      pole: null,
    });
  }
  return targets;
}

export const SERVICE_TARGETS: ServiceTarget[] = buildServiceTargets();

export const isPoleKey = (key: ServiceKey | null): key is Pole =>
  key !== null && key in POLE_LABELS;

export function findServiceTarget(key: ServiceKey): ServiceTarget | undefined {
  return SERVICE_TARGETS.find((target) => target.key === key);
}
