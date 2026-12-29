import type { Desk } from "../office-model";
import { BUILDINGS, FLOOR_SLOTS } from "./buildings";
import { buildZones } from "./layout";

export const COMMON_AREA_LABEL = "Espace commun";

export type FloorSummary = {
  /** Floor number, starting at 1 like the labels drawn in the scene. */
  floor: number;
  /** Team or pole drawn on the floor, or the common-area label. */
  label: string;
  isCommon: boolean;
  /** Names of the people seated on this floor. */
  occupants: string[];
  /** Desks on this floor with nobody at them. */
  freeSeats: number;
  /** Occupants of this floor clocked in at the office today. */
  presentCount: number;
};

export type BuildingSummary = {
  index: number;
  name: string;
  floors: FloorSummary[];
  occupantCount: number;
  freeSeatCount: number;
  /** Occupants clocked in at the office today, over every floor. */
  presentCount: number;
};

/**
 * Summarises one building from the same zones the 3D scene draws, so the
 * panel and the model always agree. Returns null for an unknown index.
 */
export function summarizeBuilding(
  buildingIndex: number,
  desks: Desk[],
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
          freeSeats: 0,
          presentCount: 0,
        };
      }
      const occupants = zone.desks.flatMap((desk) =>
        desk.occupant ? [desk.occupant.name] : [],
      );
      return {
        floor: floor + 1,
        label: zone.label,
        isCommon: false,
        occupants,
        freeSeats: zone.desks.length - occupants.length,
        presentCount: zone.desks.filter(
          (desk) => desk.occupant?.status === "office",
        ).length,
      };
    },
  );

  return {
    index: buildingIndex,
    name: spec.name,
    floors,
    occupantCount: floors.reduce(
      (total, floor) => total + floor.occupants.length,
      0,
    ),
    freeSeatCount: floors.reduce((total, floor) => total + floor.freeSeats, 0),
    presentCount: floors.reduce(
      (total, floor) => total + floor.presentCount,
      0,
    ),
  };
}
