import { POLE_LABELS, type Pole } from "@/features/users/types";

import type { Desk } from "../office-model";

/** One floor of the head office: a department grouping one or more poles. */
export type Department = {
  key: string;
  label: string;
  poles: Pole[];
};

/**
 * The company has one building with one floor per pole, ground floor first.
 * Every pole belongs to exactly one floor. Occupants without a pole sit on
 * the ground floor, at the reception.
 */
export const DEPARTMENTS: Department[] = [
  { key: "reception-hr", label: "Accueil & RH", poles: ["hr"] },
  {
    key: "customer-service",
    label: POLE_LABELS.customer_service,
    poles: ["customer_service"],
  },
  { key: "finance", label: POLE_LABELS.finance, poles: ["finance"] },
  { key: "operations", label: POLE_LABELS.operations, poles: ["operations"] },
  { key: "it", label: "IT & Tech", poles: ["it"] },
];

/** Key of the occupants without a pole, used by the service navigation. */
export const UNASSIGNED_KEY = "unassigned";

/** A team of the office: a pole, or the occupants without one. */
export type TeamKey = Pole | typeof UNASSIGNED_KEY;

/** Every team, in the order of POLE_LABELS, the people without a pole last. */
export const TEAM_KEYS: TeamKey[] = [
  ...(Object.keys(POLE_LABELS) as Pole[]),
  UNASSIGNED_KEY,
];

/** Floor hosting occupants who have no pole: the ground floor. */
export const UNASSIGNED_FLOOR = 0;

/** One floor of the office, as drawn by the 3D scene. */
export type SceneZone = {
  key: string;
  label: string;
  poles: Pole[];
  /** True when nobody sits on this floor: shown as "Équipe vide". */
  empty: boolean;
  /** Desks drawn on this floor, occupied ones first, then the free ones. */
  desks: Desk[];
};

/** Index in DEPARTMENTS of the floor where a pole sits, or -1. */
export function departmentIndexOfPole(pole: Pole): number {
  return DEPARTMENTS.findIndex((department) => department.poles.includes(pole));
}

const poleByLabel = new Map<string, Pole>(
  (Object.entries(POLE_LABELS) as [Pole, string][]).map(([pole, label]) => [
    label,
    pole,
  ]),
);

/** Pole whose label is written on an occupant, or undefined without a pole. */
export const poleOfLabel = (label: string): Pole | undefined =>
  poleByLabel.get(label);

/** Floor where a pole sits; occupants without a pole go to the ground floor. */
export function floorOfPole(pole: Pole | "" | undefined): number {
  if (!pole) return UNASSIGNED_FLOOR;
  const index = departmentIndexOfPole(pole);
  return index >= 0 ? index : UNASSIGNED_FLOOR;
}

/** Floor of an occupied desk, from its occupant's pole label. */
function floorOfDesk(desk: Desk): number {
  return floorOfPole(
    desk.occupant ? poleOfLabel(desk.occupant.pole) : undefined,
  );
}

/**
 * Groups desks by department, one zone per floor in DEPARTMENTS order, always
 * returned even when a floor is empty. Occupants go to their department's
 * floor; each free desk goes to the floor with the fewest desks so far, so
 * the floors stay level.
 */
export function buildZones(desks: Desk[]): SceneZone[] {
  const seated: Desk[][] = DEPARTMENTS.map(() => []);
  const free: Desk[][] = DEPARTMENTS.map(() => []);

  for (const desk of desks) {
    if (desk.occupant) seated[floorOfDesk(desk)].push(desk);
  }
  const size = (floor: number) => seated[floor].length + free[floor].length;
  for (const desk of desks) {
    if (desk.occupant) continue;
    let smallest = 0;
    for (let floor = 1; floor < DEPARTMENTS.length; floor++) {
      if (size(floor) < size(smallest)) smallest = floor;
    }
    free[smallest].push(desk);
  }

  return DEPARTMENTS.map((department, index) => ({
    key: department.key,
    label: department.label,
    poles: department.poles,
    empty: seated[index].length === 0,
    desks: [...seated[index], ...free[index]],
  }));
}

/** Where a desk is drawn: its floor index and the department there. */
export function locateDesk(
  deskId: string,
  desks: Desk[],
): { floor: number; department: Department } | null {
  const zones = buildZones(desks);
  const floor = zones.findIndex((zone) =>
    zone.desks.some((desk) => desk.id === deskId),
  );
  return floor >= 0 ? { floor, department: DEPARTMENTS[floor] } : null;
}
