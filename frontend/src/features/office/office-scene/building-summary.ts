import { type Desk, type Occupant, occupantsOf } from "../office-model";
import { BUILDINGS, FLOOR_SLOTS } from "./buildings";
import { buildZones, floorOfPole, poleOfLabel } from "./layout";

export const COMMON_AREA_LABEL = "Espace commun";

export type FloorSummary = {
  /** Floor number, starting at 1 like the labels drawn in the scene. */
  floor: number;
  /** Team or pole drawn on the floor, or the common-area label. */
  label: string;
  isCommon: boolean;
  /** Names of the people drawn at a desk of this floor. */
  occupants: string[];
  /** Everyone of this floor, with or without a desk in the plan. */
  peopleCount: number;
  /** Desks on this floor with nobody at them. */
  freeSeats: number;
  /** People of this floor clocked in at the office today. */
  presentCount: number;
};

export type BuildingSummary = {
  index: number;
  name: string;
  floors: FloorSummary[];
  peopleCount: number;
  freeSeatCount: number;
  /** People clocked in at the office today, over every floor. */
  presentCount: number;
};

/**
 * Summarises one building from the same zones the 3D scene draws, so the
 * panel and the model always agree. The counts read `people`, who can be more
 * numerous than the desks. Returns null for an unknown index.
 */
export function summarizeBuilding(
  buildingIndex: number,
  desks: Desk[],
  people: Occupant[] = occupantsOf(desks),
): BuildingSummary | null {
  const spec = BUILDINGS[buildingIndex];
  if (!spec) return null;

  const zones = buildZones(desks);
  const floors: FloorSummary[] = Array.from(
    { length: spec.floors },
    (_, floor) => {
      const slot = FLOOR_SLOTS.findIndex(
        (candidate) =>
          candidate.building === buildingIndex && candidate.floor === floor,
      );
      const zone = slot >= 0 ? zones[slot] : undefined;
      if (!zone) {
        return {
          floor: floor + 1,
          label: COMMON_AREA_LABEL,
          isCommon: true,
          occupants: [],
          peopleCount: 0,
          freeSeats: 0,
          presentCount: 0,
        };
      }
      const occupants = occupantsOf(zone.desks).map(({ name }) => name);
      const floorPeople = people.filter(
        (person) => floorOfPole(poleOfLabel(person.pole)) === slot,
      );
      return {
        floor: floor + 1,
        label: zone.label,
        isCommon: false,
        occupants,
        peopleCount: floorPeople.length,
        freeSeats: zone.desks.length - occupants.length,
        presentCount: floorPeople.filter((person) => person.status === "office")
          .length,
      };
    },
  );

  return {
    index: buildingIndex,
    name: spec.name,
    floors,
    peopleCount: floors.reduce((total, floor) => total + floor.peopleCount, 0),
    freeSeatCount: floors.reduce((total, floor) => total + floor.freeSeats, 0),
    presentCount: floors.reduce(
      (total, floor) => total + floor.presentCount,
      0,
    ),
  };
}
