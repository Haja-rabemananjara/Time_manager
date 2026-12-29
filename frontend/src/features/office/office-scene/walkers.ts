import * as THREE from "three";

import {
  applyPose,
  createPerson,
  partsOf,
  type Pose,
  setBadge,
  setEmphasis,
} from "./avatars";
import { type BadgeInfo, badgeKey } from "./badges";
import {
  BUILDING_DEPTH,
  BUILDINGS,
  type BuildingSpec,
  FLOOR_HEIGHT,
  FLOOR_SLOTS,
  SURFACE,
  isInBuilding,
  isPresent,
} from "./buildings";
import { disposeTree } from "./dispose";
import {
  AREA_DEPTH,
  CHAIR_OFFSET,
  CHAIR_SIZE,
  DESK_TOP_SIZE,
  type FloorPlan,
  partitionsOf,
  planFloor,
} from "./floor-plan";
import { floorAt } from "./label-visibility";
import type { SceneZone } from "./layout";
import {
  HOVER_COLOR,
  NEUTRAL_RING_COLOR,
  SELECTED_COLOR,
  STATUS_COLORS,
  TEAM_COLORS,
} from "./palette";
import { type Point, type Rect, type Walkable, findPath } from "./paths";
import { rolesOf, teamOf } from "./scene-filters";

/*
 * Figures that walk in from the street, climb to their floor and sit at their
 * desk. Who is in the building comes from the presence data, and the walk is
 * an illustration: nothing here tracks where anybody really is.
 */

/** Speeds in world units per second. */
const WALK_SPEED = 2.2;
const CLIMB_SPEED = 2.2;
/** Distance covered by one full stride of the walk cycle. */
const STRIDE = 1.6;
/** Delay between two arrivals that start together, in seconds. */
const ENTRY_STAGGER_S = 0.6;
const HOP_MS = 600;
const HOP_HEIGHT = 0.4;
/** Time a figure takes to dim or light up again when a filter changes. */
const DIM_MS = 280;
const BACK_ROW_LIFT = 0.4;

/** The street is in front of the building (+z), the door on its front face. */
const STREET_Z = BUILDING_DEPTH / 2 + 4;
const DOOR_Z = BUILDING_DEPTH / 2 + 0.6;
/** Lobby, and the row of the stair: clear of the front row of desks. */
const LOBBY_Z = BUILDING_DEPTH / 2 - 1.2;
const STAIR_INSET = 1.6;
const WALK_MARGIN = 0.6;

export type Vec3 = { x: number; y: number; z: number };

/** A person who sits in the building, and what it takes to walk to the chair. */
export type Seat = {
  personId: string;
  name: string;
  /** Status, roles and waiting request, shown over the head. */
  badge: BadgeInfo;
  /** Raises the badge of the back row, more on the upper floors, seen flatter. */
  badgeLift: number;
  /** Colour of the team, worn as a shirt. */
  teamColor: number;
  /**
   * Absent today (leave, unavailable, absent). The figure is faded and
   * already seated: nobody walks in for them. Remote workers are present.
   */
  away: boolean;
  /**
   * Sits at the desk from the start, without walking in from the street:
   * absent people, and remote workers, who are present but not in the building.
   */
  seatedAtOnce: boolean;
  /** Picks skin and hair colours, as in the desk plan. */
  seed: number;
  /** Floor ring colour: the presence status, or neutral when unknown. */
  ringColor?: number;
  spec: BuildingSpec;
  floor: number;
  /** Chair position on the floor. The figure sits here, facing the desk (+z). */
  goal: Point;
  /** Obstacles on the seat's floor: every desk and chair, but its own chair. */
  floorObstacles: Rect[];
  /** Obstacles on the ground floor, for the walk from the lobby to the stair. */
  groundObstacles: Rect[];
};

export type Leg = {
  from: Vec3;
  to: Vec3;
  start: number;
  end: number;
  /** Vertical move on the stair, rather than a walk on the floor. */
  climb: boolean;
  /** Yaw, so that the figure faces where it goes. */
  heading: number;
  /** Walked distance before this leg, and the leg's own length, for the stride. */
  distanceStart: number;
  distance: number;
};

export type Route = { start: Vec3; legs: Leg[]; duration: number };

export type Sample = {
  position: Vec3;
  heading: number;
  /** Walk-cycle phase, in radians. */
  phase: number;
};

/** People with a desk in the building: in the office, or with an unknown status. */
export { isInBuilding };

const isSameSpot = (a: Point, b: Point) =>
  Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.z - b.z) < 1e-6;

const deskRect = (x: number, z: number): Rect => ({
  minX: x - DESK_TOP_SIZE.x / 2,
  maxX: x + DESK_TOP_SIZE.x / 2,
  minZ: z - DESK_TOP_SIZE.z / 2,
  maxZ: z + DESK_TOP_SIZE.z / 2,
});

const chairRect = (x: number, z: number): Rect => ({
  minX: x - CHAIR_SIZE / 2,
  maxX: x + CHAIR_SIZE / 2,
  minZ: z - CHAIR_SIZE / 2,
  maxZ: z + CHAIR_SIZE / 2,
});

/** Desks, chairs and partitions of one floor, except the chair standing on `exclude`. */
function floorObstacles(
  plan: FloorPlan,
  spec: BuildingSpec,
  exclude?: Point,
): Rect[] {
  const furniture = plan.spots.flatMap((spot) => {
    const x = spec.x + spot.x;
    const chair = { x, z: spot.z - CHAIR_OFFSET };
    const rects = [deskRect(x, spot.z)];
    if (!exclude || !isSameSpot(exclude, chair))
      rects.push(chairRect(chair.x, chair.z));
    return rects;
  });
  const partitions = partitionsOf(plan).map((x) => ({
    minX: spec.x + x - 0.1,
    maxX: spec.x + x + 0.1,
    minZ: AREA_DEPTH.back,
    maxZ: AREA_DEPTH.front,
  }));
  return [...furniture, ...partitions];
}

/**
 * One seat per occupant, from the zones drawn in the scene. People at the
 * office (or with an unknown status) walk in when they arrive; remote workers
 * and absent people sit faded at their desk, so nobody is missing.
 */
export function planSeats(zones: SceneZone[]): Seat[] {
  const plans = zones.map((zone, index) => {
    const slot = FLOOR_SLOTS[index];
    const spec = slot ? BUILDINGS[slot.building] : undefined;
    return slot && spec
      ? { slot, spec, plan: planFloor(zone, spec.width) }
      : null;
  });

  return plans.flatMap((floor) => {
    if (!floor) return [];
    const { slot, spec, plan } = floor;
    const ground = plans.find(
      (candidate) =>
        candidate?.slot.building === slot.building &&
        candidate.slot.floor === 0,
    );
    const groundObstacles = ground ? floorObstacles(ground.plan, spec) : [];

    return plan.spots.flatMap(({ desk, x, z }) => {
      const occupant = desk.occupant;
      if (!occupant) return [];
      const goal = { x: spec.x + x, z: z - CHAIR_OFFSET };
      const seat: Seat = {
        personId: occupant.id,
        name: occupant.name,
        badge: {
          status: occupant.status,
          roles: rolesOf(occupant),
          pending: occupant.pending === true,
        },
        badgeLift: z < 0 ? slot.floor * BACK_ROW_LIFT : 0,
        teamColor: TEAM_COLORS[teamOf(occupant)],
        away: !isPresent(occupant.status),
        seatedAtOnce: !isInBuilding(occupant.status),
        seed: desk.index,
        ringColor: occupant.status ? STATUS_COLORS[occupant.status] : undefined,
        spec,
        floor: slot.floor,
        goal,
        floorObstacles: floorObstacles(plan, spec, goal),
        groundObstacles,
      };
      return [seat];
    });
  });
}

function walkableOf(spec: BuildingSpec): Walkable {
  return {
    minX: spec.x - spec.width / 2 + WALK_MARGIN,
    maxX: spec.x + spec.width / 2 - WALK_MARGIN,
    minZ: -BUILDING_DEPTH / 2 + 0.5,
    maxZ: BUILDING_DEPTH / 2 - 0.5,
    cell: 0.5,
  };
}

/** Path around the furniture. When no path exists, the straight line is used. */
function pathOnFloor(
  walkable: Walkable,
  obstacles: Rect[],
  from: Point,
  to: Point,
): Point[] {
  return findPath(walkable, obstacles, from, to) ?? [from, to];
}

/**
 * Route of one seat: from the street through the door and the lobby, then
 * either straight to the chair on the ground floor, or to the stair corner,
 * up the stair, and around the desks of the upper floor.
 */
export function buildRoute(seat: Seat): Route {
  const { spec, goal, floor } = seat;
  const walkable = walkableOf(spec);
  const street: Vec3 = { x: spec.x, y: 0, z: STREET_Z };
  const lobby: Point = { x: spec.x, z: LOBBY_Z };
  const stair: Point = { x: spec.x - spec.width / 2 + STAIR_INSET, z: LOBBY_Z };
  const floorSurface = floor * FLOOR_HEIGHT + SURFACE;

  const moves: { to: Vec3; climb: boolean }[] = [];
  const push = (points: Point[], y: number) =>
    points.forEach((point) =>
      moves.push({ to: { x: point.x, y, z: point.z }, climb: false }),
    );

  push([{ x: spec.x, z: DOOR_Z }, lobby], SURFACE);
  if (floor === 0) {
    push(pathOnFloor(walkable, seat.floorObstacles, lobby, goal), SURFACE);
  } else {
    push(pathOnFloor(walkable, seat.groundObstacles, lobby, stair), SURFACE);
    moves.push({
      to: { x: stair.x, y: floorSurface, z: stair.z },
      climb: true,
    });
    push(pathOnFloor(walkable, seat.floorObstacles, stair, goal), floorSurface);
  }

  const legs: Leg[] = [];
  let at = street;
  let time = 0;
  let distance = 0;
  for (const move of moves) {
    const dx = move.to.x - at.x;
    const dy = move.to.y - at.y;
    const dz = move.to.z - at.z;
    const length = Math.hypot(dx, dy, dz);
    // Repeated points (a path starting where the last move ended) add nothing.
    if (length < 1e-6) continue;
    const duration = move.climb
      ? Math.abs(dy) / CLIMB_SPEED
      : length / WALK_SPEED;
    legs.push({
      from: at,
      to: move.to,
      start: time,
      end: time + duration,
      climb: move.climb,
      heading: Math.atan2(dx, dz),
      distanceStart: distance,
      distance: length,
    });
    time += duration;
    distance += length;
    at = move.to;
  }
  return { start: street, legs, duration: time };
}

/** Where the figure is `t` seconds after it left the street. */
export function sampleRoute(route: Route, t: number): Sample {
  const last = route.legs[route.legs.length - 1];
  if (!last || t >= route.duration) {
    return {
      position: last ? last.to : route.start,
      heading: last ? last.heading : 0,
      phase: 0,
    };
  }

  const leg = route.legs.find((candidate) => t < candidate.end) ?? last;
  const k = THREE.MathUtils.clamp(
    (t - leg.start) / (leg.end - leg.start),
    0,
    1,
  );
  return {
    position: {
      x: THREE.MathUtils.lerp(leg.from.x, leg.to.x, k),
      y: THREE.MathUtils.lerp(leg.from.y, leg.to.y, k),
      z: THREE.MathUtils.lerp(leg.from.z, leg.to.z, k),
    },
    heading: leg.heading,
    phase: ((leg.distanceStart + k * leg.distance) / STRIDE) * Math.PI * 2,
  };
}

/** Person id of the figure a raycast object belongs to, walking up its parents. */
export function personIdOf(
  object: THREE.Object3D | null | undefined,
): string | null {
  for (let node = object ?? null; node; node = node.parent) {
    const id = node.userData.personId;
    if (typeof id === "string") return id;
  }
  return null;
}

type Walker = {
  seat: Seat;
  signature: string;
  root: THREE.Group;
  route: Route;
  /** Time at which the walk starts, on the performance clock, in ms. */
  startedAt: number;
  seated: boolean;
  pose: Pose;
  hopStart: number | null;
  /** 1 when lit, 0 when dimmed by a filter, in between while it changes. */
  emphasis: number;
};

export type WalkerSet = {
  /** Brings the figures in line with the seats: arrivals walk in, departures are removed. */
  setSeats: (seats: Seat[], now: number) => void;
  /** Advances every figure. Returns true while one still walks or hops. */
  update: (now: number) => boolean;
  /** Figures to raycast against. */
  roots: () => THREE.Object3D[];
  setHovered: (personId: string | null) => void;
  /** Dims everyone who is not in the set. Null lights everyone up again. */
  setLit: (ids: ReadonlySet<string> | null, now: number) => void;
  /** Hides the people above this floor, which is cut open. Null shows them all. */
  setTopFloor: (floor: number | null) => void;
  /** Marks the selected figure, which hops once when it is picked. */
  setSelected: (personId: string | null, now: number) => void;
  dispose: () => void;
};

/** A figure is rebuilt when its desk, its name or its look changes. Its badge and ring are updated in place. */
const signatureOf = (seat: Seat) =>
  `${seat.floor}:${seat.goal.x}:${seat.goal.z}:${seat.away}:${seat.seatedAtOnce}:${seat.name}:${seat.teamColor}`;

/**
 * Creates the figures under `parent`. The first people shown are already at
 * their desks: the view must answer at once. Those who arrive while it is open
 * walk in. With reduced motion nobody walks, hops or fades.
 */
export function createWalkerSet(
  parent: THREE.Object3D,
  reducedMotion: () => boolean,
): WalkerSet {
  const walkers = new Map<string, Walker>();
  let hovered: string | null = null;
  let selected: string | null = null;
  let lit: ReadonlySet<string> | null = null;
  let topFloor: number | null = null;
  let populated = false;
  let lastUpdate = 0;

  const targetEmphasis = (walker: Walker) =>
    lit === null || lit.has(walker.seat.personId) ? 1 : 0;

  const paintRing = (walker: Walker) => {
    const ring = partsOf(walker.root).ring;
    const isSelected = walker.seat.personId === selected;
    const isHovered = walker.seat.personId === hovered;
    ring.material.color.setHex(
      isSelected
        ? SELECTED_COLOR
        : isHovered
          ? HOVER_COLOR
          : (walker.seat.ringColor ?? NEUTRAL_RING_COLOR),
    );
  };

  /** Same person at the same desk: only the ring and the badge can differ. */
  const refresh = (walker: Walker, seat: Seat) => {
    const badgeChanged = badgeKey(seat.badge) !== badgeKey(walker.seat.badge);
    walker.seat = seat;
    paintRing(walker);
    if (!badgeChanged) return;
    setBadge(walker.root, seat.badge);
    setEmphasis(walker.root, walker.emphasis);
  };

  const placeSeated = (walker: Walker) => {
    const { seat, root } = walker;
    walker.seated = true;
    walker.pose = { kind: "sit" };
    root.position.set(
      seat.goal.x,
      seat.floor * FLOOR_HEIGHT + SURFACE,
      seat.goal.z,
    );
    root.rotation.y = 0;
    applyPose(root, walker.pose);
  };

  const removeWalker = (walker: Walker) => {
    parent.remove(walker.root);
    disposeTree(walker.root);
  };

  return {
    setSeats(seats, now) {
      const wanted = new Map(seats.map((seat) => [seat.personId, seat]));
      for (const [personId, walker] of walkers) {
        const seat = wanted.get(personId);
        if (!seat || signatureOf(seat) !== walker.signature) {
          removeWalker(walker);
          walkers.delete(personId);
        }
      }

      let arrivals = 0;
      for (const seat of seats) {
        const known = walkers.get(seat.personId);
        if (known) {
          refresh(known, seat);
          continue;
        }
        const root = createPerson({
          name: seat.name,
          seed: seat.seed,
          ringColor: seat.ringColor,
          shirtColor: seat.teamColor,
          badge: seat.badge,
          badgeLift: seat.badgeLift,
          personId: seat.personId,
          faded: seat.seatedAtOnce,
        });
        const route = buildRoute(seat);
        // First view, reduced motion, someone away: no walk, the figure sits at once.
        const instant = !populated || reducedMotion() || seat.seatedAtOnce;
        const startedAt = now + arrivals * ENTRY_STAGGER_S * 1000;
        if (!instant) arrivals += 1;
        parent.add(root);
        const walker: Walker = {
          seat,
          signature: signatureOf(seat),
          root,
          route,
          startedAt,
          seated: false,
          pose: { kind: "stand" },
          hopStart: null,
          emphasis: 1,
        };
        walker.emphasis = targetEmphasis(walker);
        setEmphasis(root, walker.emphasis);
        walkers.set(seat.personId, walker);
        paintRing(walker);
        if (instant) placeSeated(walker);
      }
      if (seats.length > 0) populated = true;
    },

    update(now) {
      let animating = false;
      // A frame's timestamp can lag behind performance.now(): never go backwards.
      const step = reducedMotion() ? 1 : Math.max(0, now - lastUpdate) / DIM_MS;
      lastUpdate = now;
      for (const walker of walkers.values()) {
        const target = targetEmphasis(walker);
        if (walker.emphasis !== target) {
          const left = target - walker.emphasis;
          walker.emphasis =
            Math.abs(left) <= step
              ? target
              : walker.emphasis + Math.sign(left) * step;
          setEmphasis(walker.root, walker.emphasis);
          if (walker.emphasis !== target) animating = true;
        }

        // Once seated, a figure stays seated, whatever the clock says.
        const elapsed = walker.seated
          ? Infinity
          : (now - walker.startedAt) / 1000;
        walker.root.visible = elapsed >= 0;
        if (elapsed < 0) {
          animating = true;
          continue;
        }

        const walking = elapsed < walker.route.duration;
        if (walking) {
          const sample = sampleRoute(walker.route, elapsed);
          walker.root.position.set(
            sample.position.x,
            sample.position.y,
            sample.position.z,
          );
          walker.root.rotation.y = sample.heading;
          walker.pose = { kind: "walk", phase: sample.phase };
          animating = true;
        } else if (!walker.seated) {
          placeSeated(walker);
        }

        // The hop lifts a figure for a moment: its body rises and falls, then settles.
        let lift = 0;
        let hopping = false;
        let hopEnded = false;
        if (walker.hopStart !== null) {
          const k = Math.max(0, now - walker.hopStart) / HOP_MS;
          if (k < 1) {
            lift = Math.sin(k * Math.PI) * HOP_HEIGHT;
            hopping = true;
            animating = true;
          } else {
            walker.hopStart = null;
            hopEnded = true;
          }
        }

        if (walking || hopping || hopEnded)
          applyPose(walker.root, walker.pose, lift);

        // Read from the height, so someone on the stair disappears on the way.
        walker.root.visible =
          topFloor === null || floorAt(walker.root.position.y) <= topFloor;
      }
      return animating;
    },

    roots: () => Array.from(walkers.values(), (walker) => walker.root),

    setHovered(personId) {
      if (personId === hovered) return;
      hovered = personId;
      for (const walker of walkers.values()) paintRing(walker);
    },

    setLit(ids, now) {
      lit = ids;
      // The loop was idle: the fade starts now, not at the last frame drawn.
      lastUpdate = now;
    },

    setTopFloor(floor) {
      topFloor = floor;
    },

    setSelected(personId, now) {
      if (personId === selected) return;
      selected = personId;
      for (const walker of walkers.values()) paintRing(walker);
      if (personId === null) return;
      const walker = walkers.get(personId);
      if (walker && !reducedMotion()) walker.hopStart = now;
    },

    dispose() {
      for (const walker of walkers.values()) removeWalker(walker);
      walkers.clear();
    },
  };
}
