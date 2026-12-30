import { POLE_LABELS } from "@/features/users/types";

import type { Desk } from "../office-model";
import { type SceneZone, type TeamKey, UNASSIGNED_KEY } from "./layout";
import { type Headcount, headcounts, teamOf } from "./scene-filters";

/** Desk top footprint, and the chair behind it (towards -z). Shared with the walkers. */
export const DESK_TOP_SIZE = { x: 1.6, z: 0.85 };
export const CHAIR_SIZE = 0.55;
export const CHAIR_OFFSET = 0.95;

/** Two rows, far enough apart for the back one to be seen over the front one. */
const ROWS_Z = [2, -2.1];
/** Carpets stop before the front corridor, which leads from the door to the stair. */
export const AREA_DEPTH = { back: -5.1, front: 3.1 };
const WALL_MARGIN = 0.7;
const AREA_GAP = 0.5;
/** Desks do not spread further than this, so a small team stays together. */
const MAX_DESK_SPACING = 3.8;
/** Narrowest area, in columns: its sign must fit. */
const MIN_COLUMNS = 1.8;

/** Part of a floor given to one team. Positions are relative to the building's centre. */
export type FloorArea = {
  team: TeamKey;
  label: string;
  centre: number;
  width: number;
  desks: Desk[];
  headcount: Headcount;
};

export type DeskSpot = { desk: Desk; x: number; z: number };

export type FloorPlan = { areas: FloorArea[]; spots: DeskSpot[] };

/**
 * Splits a floor between its teams, side by side. Every team keeps an area,
 * even with nobody in it; people without a pole get one only when there are
 * some. A team's area grows with its desks, and the free desks go to the team
 * with the fewest.
 */
export function planFloor(zone: SceneZone, buildingWidth: number): FloorPlan {
  const occupants = zone.desks.flatMap((desk) =>
    desk.occupant ? [desk.occupant] : [],
  );
  const counts = headcounts(occupants);
  const teams: TeamKey[] = [...zone.poles];
  if (counts[UNASSIGNED_KEY].total > 0 || teams.length === 0)
    teams.push(UNASSIGNED_KEY);

  const desksOf = new Map<TeamKey, Desk[]>(teams.map((team) => [team, []]));
  for (const desk of zone.desks) {
    if (desk.occupant) {
      desksOf.get(teamOf(desk.occupant))?.push(desk);
      continue;
    }
    const smallest = teams.reduce(
      (best, team) =>
        desksOf.get(team)!.length < desksOf.get(best)!.length ? team : best,
      teams[0],
    );
    desksOf.get(smallest)!.push(desk);
  }

  const columnsOf = (team: TeamKey) =>
    Math.ceil(desksOf.get(team)!.length / ROWS_Z.length);
  const weightOf = (team: TeamKey) => Math.max(MIN_COLUMNS, columnsOf(team));
  const usable =
    buildingWidth - 2 * WALL_MARGIN - (teams.length - 1) * AREA_GAP;
  const totalWeight = teams.reduce((sum, team) => sum + weightOf(team), 0);

  const areas: FloorArea[] = [];
  const spots: DeskSpot[] = [];
  let left = -buildingWidth / 2 + WALL_MARGIN;
  for (const team of teams) {
    const width = (usable * weightOf(team)) / totalWeight;
    const centre = left + width / 2;
    const desks = desksOf.get(team)!;
    areas.push({
      team,
      label: team === UNASSIGNED_KEY ? "Sans pôle" : POLE_LABELS[team],
      centre,
      width,
      desks,
      headcount: counts[team],
    });

    // The rows are shifted by half a desk, so nobody hides behind anybody.
    const columns = Math.max(1, columnsOf(team));
    const spacing = Math.min(MAX_DESK_SPACING, width / (columns + 0.5));
    desks.forEach((desk, index) => {
      const row = index % ROWS_Z.length;
      const column = Math.floor(index / ROWS_Z.length);
      const shift = desks.length > 1 ? (row === 0 ? 0.25 : -0.25) : 0;
      spots.push({
        desk,
        x: centre + (column - (columns - 1) / 2 + shift) * spacing,
        z: ROWS_Z[row],
      });
    });
    left += width + AREA_GAP;
  }
  return { areas, spots };
}

/** Middle of the gap between two areas: where the low partitions stand. */
export function partitionsOf(plan: FloorPlan): number[] {
  return plan.areas
    .slice(0, -1)
    .map((area) => area.centre + area.width / 2 + AREA_GAP / 2);
}
