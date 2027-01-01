import type { Role } from "@/features/auth/jwt";
import { POLE_LABELS, fullName, type Pole } from "@/features/users/types";

import type { PresenceEntry, PresenceStatus } from "./presence/types";

/** Desk slots on one floor of the 3D office (2 rows of 12). */
export const DESKS_PER_FLOOR = 24;

/** Floors of the 3D office, one per pole (see office-scene/layout.ts). */
export const FLOOR_COUNT = 5;

/** Number of desk slots drawn in the office: every floor full. */
export const DESK_COUNT = DESKS_PER_FLOOR * FLOOR_COUNT;

export type DeskFilter = "all" | "free" | "taken";

/** Someone who can sit at a desk: an account read from the users API. */
export type Person = {
  id: string;
  first_name: string;
  last_name: string;
  pole: Pole | "";
  role?: Role;
};

export type Occupant = {
  id: string;
  name: string;
  /** Pole label, or "" when the account has no pole. */
  pole: string;
  /**
   * Today's presence status from GET /presence/today, or undefined while it
   * is unknown (still loading, or account missing from the answer).
   */
  status?: PresenceStatus;
  role?: Role;
  /** Names of the teams of the account, from the presence answer. */
  teams?: string[];
  /** True while a remote-work request of this person waits for an answer. */
  pending?: boolean;
};

export type Desk = {
  /** Stable id, "desk-01", "desk-02" and so on. */
  id: string;
  index: number;
  occupant: Occupant | null;
};

export type DeskCounts = { total: number; free: number; taken: number };

const poleLabel = (pole: Pole | "") => (pole ? POLE_LABELS[pole] : "");

/**
 * How seats are shared between groups (the floors of the 3D office):
 * `groupOf` gives a person's group, and no group gets more than `perGroup`
 * seats. Without it, people are seated in order until the slots run out.
 */
export type SeatingRule = {
  groupOf: (person: Person) => number;
  perGroup: number;
};

const byPoleThenName = (a: Person, b: Person) =>
  poleLabel(a.pole).localeCompare(poleLabel(b.pole), "fr") ||
  fullName(a).localeCompare(fullName(b), "fr");

/**
 * Picks who gets a seat. With a rule, poles take turns so that every pole of
 * a group is seen, and a full group stops taking people.
 */
function pickSeated(
  source: Person[],
  count: number,
  rule?: SeatingRule,
): Person[] {
  const sorted = [...source].sort(byPoleThenName);
  if (!rule) return sorted.slice(0, count);

  const queues = new Map<string, Person[]>();
  for (const person of sorted) {
    const queue = queues.get(person.pole) ?? [];
    queue.push(person);
    queues.set(person.pole, queue);
  }

  const taken = new Map<number, number>();
  const picked: Person[] = [];
  let progress = true;
  while (picked.length < count && progress) {
    progress = false;
    for (const queue of queues.values()) {
      if (picked.length >= count) break;
      const next = queue[0];
      if (!next) continue;
      const group = rule.groupOf(next);
      const used = taken.get(group) ?? 0;
      if (used >= rule.perGroup) {
        queue.length = 0; // The whole pole sits in this full group.
        continue;
      }
      queue.shift();
      taken.set(group, used + 1);
      picked.push(next);
      progress = true;
    }
  }
  return picked.sort(byPoleThenName);
}

/**
 * Lays people out on the desk slots, grouped by pole then name so that
 * colleagues from the same pole sit side by side. Extra slots stay free.
 * Nobody to seat means a plan of free desks: no made-up people.
 */
export function buildDesks(
  people: Person[],
  count: number = DESK_COUNT,
  rule?: SeatingRule,
): Desk[] {
  const seated = pickSeated(people, count, rule);

  return Array.from({ length: count }, (_, index) => {
    const person = seated[index];
    return {
      id: `desk-${String(index + 1).padStart(2, "0")}`,
      index,
      occupant: person
        ? {
            id: person.id,
            name: fullName(person),
            pole: poleLabel(person.pole),
            role: person.role,
          }
        : null,
    };
  });
}

/**
 * Adds today's presence status and the team names to each occupant, matched by
 * account id. Desks are returned unchanged when there are no entries, so the
 * plan keeps its neutral look until the presence request answers.
 */
export function applyPresence(desks: Desk[], entries: PresenceEntry[]): Desk[] {
  if (entries.length === 0) return desks;
  const entryById = new Map(entries.map((entry) => [entry.id, entry]));
  return desks.map((desk) => {
    if (!desk.occupant) return desk;
    const entry = entryById.get(desk.occupant.id);
    if (!entry) return desk;
    const { status, teams } = entry;
    return { ...desk, occupant: { ...desk.occupant, status, teams } };
  });
}

/** Marks the occupants who have a remote-work request waiting for an answer. */
export function applyPendingRequests(
  desks: Desk[],
  requests: { user: { id: string } }[],
): Desk[] {
  if (requests.length === 0) return desks;
  const waiting = new Set(requests.map((request) => request.user.id));
  return desks.map((desk) =>
    desk.occupant && waiting.has(desk.occupant.id)
      ? { ...desk, occupant: { ...desk.occupant, pending: true } }
      : desk,
  );
}

/** The people sitting at these desks. */
export const occupantsOf = (desks: Desk[]): Occupant[] =>
  desks.flatMap((desk) => (desk.occupant ? [desk.occupant] : []));

/** People the plan has no desk for: they must be announced, not dropped silently. */
export function unseatedPeople<T extends { id: string }>(
  people: T[],
  desks: Desk[],
): T[] {
  const seated = new Set(desks.map((desk) => desk.occupant?.id));
  return people.filter((person) => !seated.has(person.id));
}

/** The desk where an account sits, or undefined when it has none in the plan. */
export function findDeskOf(desks: Desk[], personId: string): Desk | undefined {
  return desks.find((desk) => desk.occupant?.id === personId);
}

/** Desks matching the filter: all, free only, or taken only. */
export function filterDesks(desks: Desk[], filter: DeskFilter): Desk[] {
  if (filter === "free") return desks.filter((desk) => !desk.occupant);
  if (filter === "taken") return desks.filter((desk) => desk.occupant);
  return desks;
}

export function countDesks(desks: Desk[]): DeskCounts {
  const taken = desks.filter((desk) => desk.occupant).length;
  return { total: desks.length, free: desks.length - taken, taken };
}

/** Text shown for a desk: the occupant with their pole, or "Libre". */
export function occupantText(desk: Desk): string {
  if (!desk.occupant) return "Libre";
  const { name, pole } = desk.occupant;
  return pole ? `${name} · ${pole}` : name;
}
