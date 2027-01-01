/**
 * Walking paths on one floor: an A* search on a regular grid, where furniture
 * is a set of rectangles that people must not cross. Pure geometry, no
 * Three.js, so it can be tested on its own.
 *
 * Called by walkers.ts to route each person from the stairs to their seat.
 */

export type Point = { x: number; z: number };

export type Rect = { minX: number; maxX: number; minZ: number; maxZ: number };

export type Walkable = Rect & {
  /** Grid step, in scene units. */
  cell: number;
};

/** Clearance kept between a person and any furniture, in scene units. */
export const PERSON_CLEARANCE = 0.35;

type Node = { i: number; j: number };
type OpenEntry = { node: Node; g: number; f: number };

/**
 * Shortest route from start to goal that stays in the walkable area and out of
 * every blocked rectangle (grown by the clearance). Returns the corners of the
 * route, start and goal included, or null when the goal cannot be reached.
 */
export function findPath(
  walkable: Walkable,
  blocked: Rect[],
  start: Point,
  goal: Point,
): Point[] | null {
  const { cell } = walkable;
  const cols = Math.floor((walkable.maxX - walkable.minX) / cell) + 1;
  const rows = Math.floor((walkable.maxZ - walkable.minZ) / cell) + 1;

  const toNode = (point: Point): Node => ({
    i: clamp(Math.round((point.x - walkable.minX) / cell), 0, cols - 1),
    j: clamp(Math.round((point.z - walkable.minZ) / cell), 0, rows - 1),
  });
  const toPoint = ({ i, j }: Node): Point => ({
    x: walkable.minX + i * cell,
    z: walkable.minZ + j * cell,
  });
  const isFree = (node: Node) => {
    const p = toPoint(node);
    return !blocked.some(
      (rect) =>
        p.x >= rect.minX - PERSON_CLEARANCE &&
        p.x <= rect.maxX + PERSON_CLEARANCE &&
        p.z >= rect.minZ - PERSON_CLEARANCE &&
        p.z <= rect.maxZ + PERSON_CLEARANCE,
    );
  };

  const from = toNode(start);
  const to = toNode(goal);
  if (!isFree(to)) return null;

  const key = (node: Node) => node.j * cols + node.i;
  const heuristic = (node: Node) =>
    Math.abs(node.i - to.i) + Math.abs(node.j - to.j);
  const open = new Map<number, OpenEntry>();
  const came = new Map<number, number>();
  const best = new Map<number, number>();
  const closed = new Set<number>();

  open.set(key(from), { node: from, g: 0, f: heuristic(from) });
  best.set(key(from), 0);

  while (open.size > 0) {
    // Lowest estimated total cost first. The grid is small, a scan is enough.
    let current: OpenEntry | undefined;
    for (const entry of open.values()) {
      if (!current || entry.f < current.f) current = entry;
    }
    if (!current) break;
    const currentKey = key(current.node);
    open.delete(currentKey);

    if (current.node.i === to.i && current.node.j === to.j) {
      const cells = reconstruct(came, currentKey, cols).map(toPoint);
      return simplify([start, ...cells.slice(1), goal]);
    }
    closed.add(currentKey);

    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const next: Node = { i: current.node.i + di!, j: current.node.j + dj! };
      if (next.i < 0 || next.j < 0 || next.i >= cols || next.j >= rows)
        continue;
      const nextKey = key(next);
      if (closed.has(nextKey) || !isFree(next)) continue;

      const g = current.g + 1;
      if (g < (best.get(nextKey) ?? Infinity)) {
        best.set(nextKey, g);
        came.set(nextKey, currentKey);
        open.set(nextKey, { node: next, g, f: g + heuristic(next) });
      }
    }
  }
  return null;
}

/** Cells from the first node to the end node, first node included. */
function reconstruct(
  came: Map<number, number>,
  endKey: number,
  cols: number,
): Node[] {
  const nodes: Node[] = [];
  let current: number | undefined = endKey;
  while (current !== undefined) {
    nodes.unshift({ i: current % cols, j: Math.floor(current / cols) });
    current = came.get(current);
  }
  return nodes;
}

/** Drops intermediate points that lie on a straight line, so walkers turn only at corners. */
function simplify(points: Point[]): Point[] {
  if (points.length <= 2) return points;
  const result: Point[] = [points[0]!];
  for (let k = 1; k < points.length - 1; k++) {
    const prev = result[result.length - 1]!;
    const here = points[k]!;
    const next = points[k + 1]!;
    const sameX = prev.x === here.x && here.x === next.x;
    const sameZ = prev.z === here.z && here.z === next.z;
    if (!sameX && !sameZ) result.push(here);
  }
  result.push(points[points.length - 1]!);
  return result;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
