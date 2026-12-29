import { describe, expect, it } from "vitest";

import { PERSON_CLEARANCE, type Rect, findPath } from "./paths";

const floor = { minX: -6, maxX: 6, minZ: -5, maxZ: 5, cell: 0.5 };

/** True when the straight segment from a to b crosses the rectangle (grown by clearance). */
function crosses(
  a: { x: number; z: number },
  b: { x: number; z: number },
  rect: Rect,
) {
  const steps = 200;
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    const x = a.x + (b.x - a.x) * t;
    const z = a.z + (b.z - a.z) * t;
    if (
      x > rect.minX - PERSON_CLEARANCE &&
      x < rect.maxX + PERSON_CLEARANCE &&
      z > rect.minZ - PERSON_CLEARANCE &&
      z < rect.maxZ + PERSON_CLEARANCE
    ) {
      return true;
    }
  }
  return false;
}

describe("findPath", () => {
  it("goes straight when nothing is in the way", () => {
    const path = findPath(floor, [], { x: -4, z: 0 }, { x: 4, z: 0 });
    expect(path).toEqual([
      { x: -4, z: 0 },
      { x: 4, z: 0 },
    ]);
  });

  it("walks around a desk instead of through it", () => {
    const desk: Rect = { minX: -1, maxX: 1, minZ: -0.5, maxZ: 0.5 };
    const start = { x: -4, z: 0 };
    const goal = { x: 4, z: 0 };

    const path = findPath(floor, [desk], start, goal);

    expect(path).not.toBeNull();
    expect(path![0]).toEqual(start);
    expect(path![path!.length - 1]).toEqual(goal);
    for (let k = 1; k < path!.length; k++) {
      expect(crosses(path![k - 1]!, path![k]!, desk)).toBe(false);
    }
  });

  it("returns null when the goal sits on furniture", () => {
    const desk: Rect = { minX: 2, maxX: 4, minZ: -1, maxZ: 1 };
    expect(findPath(floor, [desk], { x: 0, z: 0 }, { x: 3, z: 0 })).toBeNull();
  });

  it("returns null when the furniture walls the goal off", () => {
    const wall: Rect[] = [{ minX: 1, maxX: 1.5, minZ: -5, maxZ: 5 }];
    expect(findPath(floor, wall, { x: -4, z: 0 }, { x: 4, z: 0 })).toBeNull();
  });
});
