import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { POLE_LABELS } from "@/features/users/types";

import type { Desk, Occupant } from "../office-model";
import { BUILDINGS, FLOOR_HEIGHT } from "./buildings";
import { CHAIR_OFFSET, planFloor } from "./floor-plan";
import { buildZones, departmentIndexOfPole } from "./layout";
import { partsOf } from "./avatars";
import {
  buildRoute,
  createWalkerSet,
  personIdOf,
  planSeats,
  sampleRoute,
} from "./walkers";

const IT_FLOOR = departmentIndexOfPole("it");

const SURFACE = 0.27;

/** Twelve empty desks, as buildDesks lays them out. */
const emptyDesks = (): Desk[] =>
  Array.from({ length: 12 }, (_, index) => ({
    id: `desk-${String(index + 1).padStart(2, "0")}`,
    index,
    occupant: null,
  }));

function seat(desks: Desk[], index: number, occupant: Occupant): void {
  desks[index] = { ...desks[index], occupant };
}

describe("planSeats", () => {
  /** Ada at the office, Bob unknown, Cy remote, Dan on leave. */
  const mixedDesks = () => {
    const desks = emptyDesks();
    seat(desks, 0, { id: "ada", name: "Ada", pole: "", status: "office" });
    seat(desks, 1, { id: "bob", name: "Bob", pole: POLE_LABELS.it });
    seat(desks, 2, {
      id: "cy",
      name: "Cy",
      pole: POLE_LABELS.hr,
      status: "remote",
    });
    seat(desks, 3, {
      id: "dan",
      name: "Dan",
      pole: POLE_LABELS.finance,
      status: "leave",
    });
    return desks;
  };
  const ids = (seats: ReturnType<typeof planSeats>) =>
    seats.map((item) => item.personId).sort();

  it("seats every occupant, absent people included, so nobody disappears", () => {
    const seats = planSeats(buildZones(mixedDesks()));

    expect(ids(seats)).toEqual(["ada", "bob", "cy", "dan"]);
    const cy = seats.find((item) => item.personId === "cy");
    // Remote work is no absence, but nobody walks in from the street either.
    expect(cy?.away).toBe(false);
    expect(cy?.seatedAtOnce).toBe(true);
    const dan = seats.find((item) => item.personId === "dan");
    expect(dan?.away).toBe(true);
    expect(dan?.seatedAtOnce).toBe(true);
    const ada = seats.find((item) => item.personId === "ada");
    expect(ada?.away).toBe(false);
    expect(ada?.seatedAtOnce).toBe(false);
  });

  it("carries what the marker over the head must tell", () => {
    const desks = emptyDesks();
    seat(desks, 0, {
      id: "eve",
      name: "Eve",
      pole: POLE_LABELS.hr,
      status: "remote",
      role: "manager",
      pending: true,
    });
    expect(planSeats(buildZones(desks))[0].badge).toEqual({
      status: "remote",
      roles: ["manager", "hr"],
      pending: true,
    });
  });

  it("puts each seat on its zone floor, with its chair in front of the desk", () => {
    const desks = emptyDesks();
    seat(desks, 0, { id: "bob", name: "Bob", pole: POLE_LABELS.it });
    const zones = buildZones(desks);

    const [bob] = planSeats(zones);

    // The IT zone is the last one, on the top floor.
    expect(bob.floor).toBe(IT_FLOOR);
    expect(zones[IT_FLOOR].desks[0].occupant?.id).toBe("bob");
    // The chair stands behind its desk, towards the back of the building.
    const spot = planFloor(zones[IT_FLOOR], BUILDINGS[0].width).spots[0];
    expect(bob.goal.x).toBeCloseTo(spot.x, 5);
    expect(bob.goal.z).toBeCloseTo(spot.z - CHAIR_OFFSET, 5);
  });

  it("keeps the own chair out of its obstacles, and the other desks in", () => {
    const desks = emptyDesks();
    seat(desks, 0, { id: "bob", name: "Bob", pole: POLE_LABELS.it });
    const zones = buildZones(desks);

    const [bob] = planSeats(zones);

    // Every desk adds a desk top and a chair, except the seat's own chair.
    expect(bob.floorObstacles).toHaveLength(
      2 * zones[IT_FLOOR].desks.length - 1,
    );
  });
});

describe("buildRoute", () => {
  it("walks straight to a ground-floor chair, without climbing", () => {
    const desks = emptyDesks();
    seat(desks, 0, { id: "ada", name: "Ada", pole: "", status: "office" });
    const [ada] = planSeats(buildZones(desks));

    const route = buildRoute(ada);

    expect(route.duration).toBeGreaterThan(0);
    expect(route.legs.some((leg) => leg.climb)).toBe(false);
    const last = route.legs[route.legs.length - 1];
    expect(last.to.x).toBeCloseTo(ada.goal.x, 5);
    expect(last.to.z).toBeCloseTo(ada.goal.z, 5);
    expect(last.to.y).toBeCloseTo(SURFACE, 5);
  });

  it("climbs the stair once for an upper-floor chair, then walks to it", () => {
    const desks = emptyDesks();
    seat(desks, 0, { id: "bob", name: "Bob", pole: POLE_LABELS.it });
    const [bob] = planSeats(buildZones(desks));

    const route = buildRoute(bob);

    const climbs = route.legs.filter((leg) => leg.climb);
    expect(climbs).toHaveLength(1);
    expect(climbs[0].from.y).toBeCloseTo(SURFACE, 5);
    expect(climbs[0].to.y).toBeCloseTo(IT_FLOOR * FLOOR_HEIGHT + SURFACE, 5);
    const last = route.legs[route.legs.length - 1];
    expect(last.to.y).toBeCloseTo(IT_FLOOR * FLOOR_HEIGHT + SURFACE, 5);
    expect(last.to.x).toBeCloseTo(bob.goal.x, 5);
    expect(last.to.z).toBeCloseTo(bob.goal.z, 5);
  });

  it("gives legs that follow one another in time", () => {
    const desks = emptyDesks();
    seat(desks, 0, { id: "bob", name: "Bob", pole: POLE_LABELS.it });
    const [bob] = planSeats(buildZones(desks));

    const { legs, duration } = buildRoute(bob);

    legs.forEach((leg, index) => {
      expect(leg.end).toBeGreaterThan(leg.start);
      if (index > 0) expect(leg.start).toBeCloseTo(legs[index - 1].end, 9);
    });
    expect(legs[legs.length - 1].end).toBeCloseTo(duration, 9);
  });
});

describe("sampleRoute", () => {
  it("starts in the street and ends at the chair", () => {
    const desks = emptyDesks();
    seat(desks, 0, { id: "ada", name: "Ada", pole: "", status: "office" });
    const [ada] = planSeats(buildZones(desks));
    const route = buildRoute(ada);

    const start = sampleRoute(route, 0);
    const end = sampleRoute(route, route.duration + 5);

    expect(start.position.z).toBeCloseTo(route.start.z, 5);
    expect(end.position.x).toBeCloseTo(ada.goal.x, 5);
    expect(end.position.z).toBeCloseTo(ada.goal.z, 5);
    expect(Number.isFinite(sampleRoute(route, route.duration / 2).phase)).toBe(
      true,
    );
  });
});

describe("personIdOf", () => {
  it("finds the figure a picked part belongs to", () => {
    const figure = new THREE.Group();
    figure.userData = { personId: "ada" };
    const part = new THREE.Mesh();
    figure.add(part);

    expect(personIdOf(part)).toBe("ada");
    expect(personIdOf(null)).toBeNull();
  });
});

describe("createWalkerSet", () => {
  const desksWith = (occupants: Occupant[]) => {
    const desks = emptyDesks();
    occupants.forEach((occupant, index) => seat(desks, index, occupant));
    return planSeats(buildZones(desks));
  };
  const ada: Occupant = {
    id: "ada",
    name: "Ada",
    pole: POLE_LABELS.it,
    status: "office",
  };
  const bob: Occupant = { ...ada, id: "bob", name: "Bob" };

  function setup(reducedMotion = false) {
    const set = createWalkerSet(new THREE.Group(), () => reducedMotion);
    const figure = (id: string) =>
      set.roots().find((root) => personIdOf(root) === id)!;
    const opacity = (id: string) => {
      const mesh = partsOf(figure(id)).body.getObjectByProperty(
        "isMesh",
        true,
      ) as THREE.Mesh;
      return (mesh.material as THREE.Material).opacity;
    };
    return { set, figure, opacity };
  }

  it("shows everyone at their desk on load, without waiting for a walk", () => {
    const { set } = setup();
    set.setSeats(desksWith([ada, bob]), 0);
    expect(set.update(0)).toBe(false);
    expect(set.roots().every((root) => root.visible)).toBe(true);
  });

  it("keeps seated people at their desk when a late frame carries an older time", () => {
    // Frame timestamps can lag behind performance.now() after a slow frame.
    const { set, figure } = setup();
    set.setSeats(desksWith([ada]), 20000);
    set.update(20000);
    const seated = figure("ada").position.clone();

    expect(set.update(16000)).toBe(false);
    expect(figure("ada").position.distanceTo(seated)).toBe(0);
  });

  it("walks in the people who arrive while the page is open", () => {
    const { set, figure } = setup();
    set.setSeats(desksWith([ada]), 0);
    set.update(0);
    set.setSeats(desksWith([ada, bob]), 1000);
    expect(set.update(1100)).toBe(true);
    expect(figure("bob").position.z).toBeGreaterThan(5);
  });

  it("places newcomers at once when motion is reduced", () => {
    const { set } = setup(true);
    set.setSeats(desksWith([ada]), 0);
    set.setSeats(desksWith([ada, bob]), 1000);
    expect(set.update(1000)).toBe(false);
  });

  it("dims the others progressively, and keeps them in the scene", () => {
    const { set, opacity } = setup();
    set.setSeats(desksWith([ada, bob]), 0);
    set.update(0);

    set.setLit(new Set(["ada"]), 0);
    expect(set.update(100)).toBe(true);
    const halfway = opacity("bob");
    expect(halfway).toBeLessThan(1);
    expect(set.update(2000)).toBe(false);
    expect(opacity("bob")).toBeLessThan(halfway);
    expect(opacity("ada")).toBe(1);
    expect(set.roots()).toHaveLength(2);

    set.setLit(null, 2000);
    set.update(4000);
    expect(opacity("bob")).toBe(1);
  });

  it("dims at once when motion is reduced", () => {
    const { set, opacity } = setup(true);
    set.setSeats(desksWith([ada, bob]), 0);
    set.setLit(new Set(["ada"]), 0);
    expect(set.update(0)).toBe(false);
    expect(opacity("bob")).toBeLessThan(0.5);
  });

  it("keeps the filter on people whose figure is rebuilt", () => {
    const { set, opacity } = setup(true);
    set.setSeats(desksWith([ada, bob]), 0);
    set.setLit(new Set(["ada"]), 0);
    set.setSeats(desksWith([ada, { ...bob, status: "leave" }]), 10);
    set.update(10);
    expect(opacity("bob")).toBeLessThan(0.5);
  });

  it("changes the marker without rebuilding the figure when a request is answered", () => {
    const { set, figure } = setup();
    set.setSeats(desksWith([{ ...ada, pending: true }]), 0);
    const before = figure("ada");
    const badge = partsOf(before).badge;
    set.setSeats(desksWith([ada]), 100);
    expect(figure("ada")).toBe(before);
    expect(partsOf(before).badge).not.toBe(badge);
  });

  it("hides the people of the floors above the one in focus", () => {
    const { set, figure } = setup();
    const flo: Occupant = { ...ada, id: "flo", pole: POLE_LABELS.finance };
    set.setSeats(desksWith([ada, flo]), 0);
    set.setTopFloor(departmentIndexOfPole("finance"));
    set.update(0);
    expect(figure("ada").visible).toBe(false);
    expect(figure("flo").visible).toBe(true);
    set.setTopFloor(null);
    set.update(1);
    expect(figure("ada").visible).toBe(true);
  });
});
