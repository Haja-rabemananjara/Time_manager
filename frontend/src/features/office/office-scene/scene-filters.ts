import type { Pole } from "@/features/users/types";

import type { Occupant } from "../office-model";
import type { PresenceStatus } from "../presence/types";
import { TEAM_KEYS, type TeamKey, UNASSIGNED_KEY, poleOfLabel } from "./layout";

/**
 * Filters of the 3D office. A filter never removes anybody: the people who
 * match stay lit, the others are dimmed. The scene and the counters read the
 * same rules here, so they cannot disagree.
 */

/** "pending" is not a presence status: it crosses the three others. */
export type StatusFilter = "present" | "remote" | "absent" | "pending";
/** "hr" is a pole, not an account role: an HR manager is both. */
export type RoleFilter = "manager" | "admin" | "hr" | "employee";

export type SceneFilter = {
  status: StatusFilter | null;
  role: RoleFilter | null;
  team: TeamKey | null;
};

export const NO_FILTER: SceneFilter = { status: null, role: null, team: null };

export const STATUS_FILTERS: StatusFilter[] = [
  "present",
  "remote",
  "absent",
  "pending",
];
export const ROLE_FILTERS: RoleFilter[] = [
  "manager",
  "admin",
  "hr",
  "employee",
];

export type FacetCounts = {
  /** People in the plan, whatever the filters. */
  total: number;
  /** People matching every active filter: the ones left lit in the scene. */
  matching: number;
  status: Record<StatusFilter, number>;
  role: Record<RoleFilter, number>;
};

/**
 * Presence as three groups. "present" means in the building: remote work has
 * its own group. Null while the status is unknown, which is never a guess.
 */
export function statusGroupOf(
  status: PresenceStatus | undefined,
): Exclude<StatusFilter, "pending"> | null {
  if (status === undefined) return null;
  if (status === "office") return "present";
  return status === "remote" ? "remote" : "absent";
}

/** Team an occupant belongs to in the plan. */
export const teamOf = (occupant: Occupant): TeamKey =>
  poleOfLabel(occupant.pole) ?? UNASSIGNED_KEY;

const HR_POLE: Pole = "hr";

/** Markers a person carries. An HR manager has two: the role and the pole. */
export function rolesOf(occupant: Occupant): RoleFilter[] {
  const isHr = teamOf(occupant) === HR_POLE;
  const roles: RoleFilter[] = [];
  if (occupant.role === "admin" || occupant.role === "manager")
    roles.push(occupant.role);
  if (isHr) roles.push("hr");
  if (occupant.role === "employee" && !isHr) roles.push("employee");
  return roles;
}

const hasStatus = (occupant: Occupant, status: StatusFilter | null) =>
  status === null ||
  (status === "pending"
    ? occupant.pending === true
    : statusGroupOf(occupant.status) === status);

const hasRole = (occupant: Occupant, role: RoleFilter | null) =>
  role === null || rolesOf(occupant).includes(role);

const hasTeam = (occupant: Occupant, team: TeamKey | null) =>
  team === null || teamOf(occupant) === team;

const matches = (occupant: Occupant, { status, role, team }: SceneFilter) =>
  hasStatus(occupant, status) &&
  hasRole(occupant, role) &&
  hasTeam(occupant, team);

export const isFiltering = (filter: SceneFilter) =>
  filter.status !== null || filter.role !== null || filter.team !== null;

/** Ids left lit by the filter, or null when nothing is filtered. */
export function matchingIds(
  occupants: Occupant[],
  filter: SceneFilter,
): ReadonlySet<string> | null {
  if (!isFiltering(filter)) return null;
  return new Set(
    occupants
      .filter((occupant) => matches(occupant, filter))
      .map((occupant) => occupant.id),
  );
}

/**
 * Counter of each button: how many people it would light up, given the other
 * filters. A button ignores its own group, so its siblings stay countable.
 */
export function countFacets(
  occupants: Occupant[],
  filter: SceneFilter,
): FacetCounts {
  const count = (candidate: SceneFilter) =>
    occupants.filter((occupant) => matches(occupant, candidate)).length;
  const byStatus = (status: StatusFilter) => count({ ...filter, status });
  const byRole = (role: RoleFilter) => count({ ...filter, role });

  return {
    total: occupants.length,
    matching: count(filter),
    status: {
      present: byStatus("present"),
      remote: byStatus("remote"),
      absent: byStatus("absent"),
      pending: byStatus("pending"),
    },
    role: {
      manager: byRole("manager"),
      admin: byRole("admin"),
      hr: byRole("hr"),
      employee: byRole("employee"),
    },
  };
}

/** Sets a filter, or clears it when it was already set to this value. */
export function toggled<K extends keyof SceneFilter>(
  filter: SceneFilter,
  key: K,
  value: NonNullable<SceneFilter[K]>,
): SceneFilter {
  return { ...filter, [key]: filter[key] === value ? null : value };
}

/** Head count of a team, from the people who have a desk in the plan. */
export type Headcount = {
  /** At the office now, so at an occupied desk. */
  present: number;
  total: number;
  /** People whose presence could not be read. */
  unknown: number;
  /** People with a request waiting for an answer. */
  pending: number;
};

/** Head count of every team, the empty ones included. */
export function headcounts(occupants: Occupant[]): Record<TeamKey, Headcount> {
  const counts = Object.fromEntries(
    TEAM_KEYS.map((team) => [
      team,
      { present: 0, total: 0, unknown: 0, pending: 0 },
    ]),
  ) as Record<TeamKey, Headcount>;
  for (const occupant of occupants) {
    const count = counts[teamOf(occupant)];
    count.total += 1;
    if (occupant.status === "office") count.present += 1;
    if (occupant.status === undefined) count.unknown += 1;
    if (occupant.pending) count.pending += 1;
  }
  return counts;
}

/** "4 au bureau sur 6 personnes", or `emptyText` for a team with nobody. */
export function headcountText(count: Headcount, emptyText: string): string {
  if (count.total === 0) return emptyText;
  const people = `personne${count.total > 1 ? "s" : ""}`;
  if (count.unknown === count.total)
    return `${count.total} ${people}, présence inconnue`;
  return `${count.present} au bureau sur ${count.total} ${people}`;
}
