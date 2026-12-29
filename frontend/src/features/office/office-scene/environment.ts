import * as THREE from "three";

import { BUILDINGS } from "./buildings";
import {
  BENCH_METAL,
  BENCH_WOOD,
  BUILDING_TRIM,
  BUSH_COLOR,
  CROSSWALK_COLOR,
  CROWN_DARK,
  CROWN_LIGHT,
  CROWN_MID,
  FLOWER_COLORS,
  GROUND_ACCENT,
  GROUND_COLOR,
  LAMP_LIGHT,
  LAMP_POST,
  NEIGHBOUR_COLORS,
  PLANTER_COLOR,
  ROAD_COLOR,
  ROAD_LINE_COLOR,
  SIDEWALK_COLOR,
  SIDEWALK_EDGE,
  STONE_PATH,
  TRASH_BIN,
  TRUNK_COLOR,
} from "./palette";

/** Street layout, in scene units. The office faces the road on the +z side. */
const SIDEWALK_Z = 15.2;
const SIDEWALK_WIDTH = 3.2;
const ROAD_Z = 22;
const ROAD_WIDTH = 10;
const FRONT_TREE_Z = 11;
const BACK_TREE_Z = -22;
const LAMP_Z = 13.9;
const BENCH_Z = 13.2;
const PLANTER_Z = 7.6;
const CROSSWALK_X = [-15, 16];

/** Fixed seed: the same street on every load, with natural-looking variety. */
const SEED = 20260;

/** Small seeded PRNG (mulberry32), so scattered details never change between renders. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Positions along x from `from` to `to`, spaced randomly, skipping avoided spots. */
function scatterX(
  random: () => number,
  from: number,
  to: number,
  gap: [number, number],
  avoid: (x: number) => boolean,
): number[] {
  const positions: number[] = [];
  for (let x = from; x <= to; x += gap[0] + random() * (gap[1] - gap[0])) {
    if (!avoid(x)) positions.push(x);
  }
  return positions;
}

/** Clear ground kept on each side of a building's front. */
const FRONT_CLEARANCE = 5;

/**
 * True when x sits in front of a building. Nothing tall goes there: a tree or
 * a lamp would stand between the camera and the people of the ground floor.
 */
const nearBuilding = (x: number) =>
  BUILDINGS.some(
    (building) =>
      Math.abs(x - building.x) < building.width / 2 + FRONT_CLEARANCE,
  );

/** Flat rectangle lying on the ground, facing up. */
function flat(
  width: number,
  depth: number,
  material: THREE.Material,
  x: number,
  z: number,
  y = 0,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  return mesh;
}

/** Lawn, darker patches, and the stone paths from each entrance down to the sidewalk. */
function buildGround(random: () => number): THREE.Group {
  const group = new THREE.Group();
  group.add(
    flat(
      260,
      180,
      new THREE.MeshStandardMaterial({ color: GROUND_COLOR, roughness: 0.95 }),
      0,
      0,
    ),
  );

  // Darker lawn patches break up the flat green.
  const patchMaterial = new THREE.MeshStandardMaterial({
    color: GROUND_ACCENT,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });
  for (let i = 0; i < 14; i++) {
    const width = 6 + random() * 8;
    const depth = 4 + random() * 6;
    group.add(
      flat(
        width,
        depth,
        patchMaterial,
        -120 + random() * 240,
        -75 + random() * 78,
        0.008,
      ),
    );
  }

  const pathMaterial = new THREE.MeshStandardMaterial({
    color: STONE_PATH,
    roughness: 0.8,
  });
  for (const building of BUILDINGS) {
    const path = new THREE.Mesh(
      new THREE.BoxGeometry(5, 0.06, 8.2),
      pathMaterial,
    );
    path.position.set(building.x, 0.03, 9.7);
    path.receiveShadow = true;
    group.add(path);
  }
  return group;
}

/** Asphalt road with edge lines, a dashed centre line, zebra crossings, curb and pavement. */
function buildRoad(): THREE.Group {
  const group = new THREE.Group();

  group.add(
    flat(
      260,
      ROAD_WIDTH,
      new THREE.MeshStandardMaterial({ color: ROAD_COLOR, roughness: 0.9 }),
      0,
      ROAD_Z,
      0.03,
    ),
    flat(
      260,
      SIDEWALK_WIDTH,
      new THREE.MeshStandardMaterial({
        color: SIDEWALK_COLOR,
        roughness: 0.85,
      }),
      0,
      SIDEWALK_Z,
      0.02,
    ),
  );

  const curb = new THREE.Mesh(
    new THREE.BoxGeometry(260, 0.16, 0.22),
    new THREE.MeshStandardMaterial({ color: SIDEWALK_EDGE, roughness: 0.8 }),
  );
  curb.position.set(0, 0.08, ROAD_Z - ROAD_WIDTH / 2 - 0.11);
  curb.castShadow = true;
  group.add(curb);

  const lineMaterial = new THREE.MeshBasicMaterial({ color: ROAD_LINE_COLOR });
  group.add(
    flat(260, 0.18, lineMaterial, 0, ROAD_Z - ROAD_WIDTH / 2 + 0.5, 0.05),
    flat(260, 0.18, lineMaterial, 0, ROAD_Z + ROAD_WIDTH / 2 - 0.5, 0.05),
  );
  for (let x = -120; x <= 120; x += 7) {
    group.add(flat(3.2, 0.3, lineMaterial, x, ROAD_Z, 0.05));
  }

  const crosswalkMaterial = new THREE.MeshBasicMaterial({
    color: CROSSWALK_COLOR,
  });
  for (const centreX of CROSSWALK_X) {
    for (let i = 0; i < 6; i++) {
      group.add(
        flat(
          0.6,
          ROAD_WIDTH - 1,
          crosswalkMaterial,
          centreX + (i - 2.5) * 1.2,
          ROAD_Z,
          0.06,
        ),
      );
    }
  }
  return group;
}

type TreeSpec = {
  x: number;
  z: number;
  scale: number;
  turn: number;
  color: number;
};

/** One tree type drawn as instances: a single draw call for every tree of that kind. */
function buildTreeType(
  crownGeometry: THREE.BufferGeometry,
  specs: TreeSpec[],
  crownOptions: THREE.MeshStandardMaterialParameters,
): THREE.Group {
  const group = new THREE.Group();
  const trunkGeometry = new THREE.CylinderGeometry(0.22, 0.3, 2.6, 10);
  trunkGeometry.translate(0, 1.3, 0);

  const trunks = new THREE.InstancedMesh(
    trunkGeometry,
    new THREE.MeshStandardMaterial({ color: TRUNK_COLOR, roughness: 0.9 }),
    specs.length,
  );
  const crowns = new THREE.InstancedMesh(
    crownGeometry,
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.8,
      ...crownOptions,
    }),
    specs.length,
  );

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const axis = new THREE.Vector3(0, 1, 0);
  const rotation = new THREE.Quaternion();
  const colour = new THREE.Color();

  specs.forEach((spec, index) => {
    position.set(spec.x, 0, spec.z);
    scale.setScalar(spec.scale);
    rotation.setFromAxisAngle(axis, spec.turn);
    matrix.compose(position, rotation, scale);
    trunks.setMatrixAt(index, matrix);
    crowns.setMatrixAt(index, matrix);
    crowns.setColorAt(index, colour.setHex(spec.color));
  });

  trunks.castShadow = true;
  crowns.castShadow = true;
  group.add(trunks, crowns);
  return group;
}

/** Trees in two rows (in front of the office and behind it), three species, varied sizes and greens. */
function buildTrees(random: () => number): THREE.Group {
  const broadleaf = new THREE.IcosahedronGeometry(2.1, 1);
  broadleaf.translate(0, 3.9, 0);
  const conifer = new THREE.ConeGeometry(1.8, 4.2, 9);
  conifer.translate(0, 3.4, 0);
  const columnar = new THREE.SphereGeometry(1.1, 12, 10);
  columnar.scale(1, 2.2, 1);
  columnar.translate(0, 4.2, 0);

  type Kind = "broadleaf" | "conifer" | "columnar";
  const pickKind = (): Kind => {
    const roll = random();
    if (roll < 0.6) return "broadleaf";
    return roll < 0.85 ? "conifer" : "columnar";
  };
  const greens = [CROWN_DARK, CROWN_MID, CROWN_LIGHT];

  const rows = [
    { z: FRONT_TREE_Z, xs: scatterX(random, -122, 122, [7, 11], nearBuilding) },
    { z: BACK_TREE_Z, xs: scatterX(random, -122, 122, [6, 10], () => false) },
  ];
  const byKind: Record<Kind, TreeSpec[]> = {
    broadleaf: [],
    conifer: [],
    columnar: [],
  };
  for (const row of rows) {
    for (const x of row.xs) {
      byKind[pickKind()].push({
        x: x + (random() - 0.5) * 1.2,
        z: row.z + (random() - 0.5) * 2.2,
        scale: 0.85 + random() * 0.35,
        turn: random() * Math.PI * 2,
        color: greens[Math.floor(random() * greens.length)],
      });
    }
  }

  const group = new THREE.Group();
  group.add(
    buildTreeType(broadleaf, byKind.broadleaf, { flatShading: true }),
    buildTreeType(conifer, byKind.conifer, { flatShading: false }),
    buildTreeType(columnar, byKind.columnar, { flatShading: false }),
  );
  return group;
}

/** Planters at both ends of each front, with shrubs and small flowers. */
function buildPlanters(random: () => number): THREE.Group {
  const group = new THREE.Group();
  const planterGeometry = new THREE.BoxGeometry(2, 0.6, 1.2);
  const planterMaterial = new THREE.MeshStandardMaterial({
    color: PLANTER_COLOR,
    roughness: 0.85,
  });
  const bushGeometry = new THREE.SphereGeometry(0.55, 10, 8);
  const bushMaterial = new THREE.MeshStandardMaterial({
    color: BUSH_COLOR,
    roughness: 0.9,
  });
  const flowerGeometry = new THREE.SphereGeometry(0.12, 6, 5);
  const flowerMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.6,
  });

  const centres: number[] = [];
  for (const building of BUILDINGS) {
    const side = building.width / 2 + 2.6;
    centres.push(building.x - side, building.x + side);
  }

  const bushes = new THREE.InstancedMesh(
    bushGeometry,
    bushMaterial,
    centres.length * 3,
  );
  const flowers = new THREE.InstancedMesh(
    flowerGeometry,
    flowerMaterial,
    centres.length * 4,
  );
  const matrix = new THREE.Matrix4();
  const colour = new THREE.Color();
  let bushIndex = 0;
  let flowerIndex = 0;

  for (const x of centres) {
    const planter = new THREE.Mesh(planterGeometry, planterMaterial);
    planter.position.set(x, 0.3, PLANTER_Z);
    planter.castShadow = true;
    planter.receiveShadow = true;
    group.add(planter);

    for (let i = 0; i < 3; i++) {
      matrix.makeTranslation(
        x - 0.6 + i * 0.6,
        1.0 + random() * 0.15,
        PLANTER_Z + (random() - 0.5) * 0.3,
      );
      bushes.setMatrixAt(bushIndex++, matrix);
    }
    for (let i = 0; i < 4; i++) {
      matrix.makeTranslation(
        x - 0.9 + random() * 1.8,
        1.45,
        PLANTER_Z + (random() - 0.5) * 0.8,
      );
      flowers.setMatrixAt(flowerIndex, matrix);
      flowers.setColorAt(
        flowerIndex,
        colour.setHex(
          FLOWER_COLORS[Math.floor(random() * FLOWER_COLORS.length)],
        ),
      );
      flowerIndex++;
    }
  }

  bushes.castShadow = true;
  group.add(bushes, flowers);
  return group;
}

/** Street lamps on the sidewalk, one about every 23 units, none before the office. */
function buildLamps(): THREE.Group {
  const group = new THREE.Group();
  const poleGeometry = new THREE.CylinderGeometry(0.1, 0.13, 5, 8);
  const armGeometry = new THREE.BoxGeometry(0.1, 0.1, 1.1);
  const headGeometry = new THREE.BoxGeometry(0.5, 0.16, 0.35);
  const bulbGeometry = new THREE.SphereGeometry(0.16, 10, 8);
  const metal = new THREE.MeshStandardMaterial({
    color: LAMP_POST,
    roughness: 0.5,
    metalness: 0.4,
  });
  const bulb = new THREE.MeshStandardMaterial({
    color: LAMP_LIGHT,
    emissive: LAMP_LIGHT,
    emissiveIntensity: 0.9,
  });

  for (let x = -115; x <= 115; x += 23) {
    if (nearBuilding(x)) continue;
    const lamp = new THREE.Group();
    lamp.position.set(x, 0, LAMP_Z);
    const pole = new THREE.Mesh(poleGeometry, metal);
    pole.position.y = 2.5;
    const arm = new THREE.Mesh(armGeometry, metal);
    arm.position.set(0, 4.95, 0.5);
    const head = new THREE.Mesh(headGeometry, metal);
    head.position.set(0, 4.8, 1.0);
    const light = new THREE.Mesh(bulbGeometry, bulb);
    light.position.set(0, 4.7, 1.0);
    pole.castShadow = true;
    arm.castShadow = true;
    head.castShadow = true;
    lamp.add(pole, arm, head, light);
    group.add(lamp);
  }
  return group;
}

/** Benches and litter bins on the lawn edge, kept away from the entrances. */
function buildFurniture(): THREE.Group {
  const group = new THREE.Group();
  const seatGeometry = new THREE.BoxGeometry(2.2, 0.12, 0.5);
  const backGeometry = new THREE.BoxGeometry(2.2, 0.5, 0.1);
  const legGeometry = new THREE.BoxGeometry(0.1, 0.5, 0.5);
  const wood = new THREE.MeshStandardMaterial({
    color: BENCH_WOOD,
    roughness: 0.75,
  });
  const metal = new THREE.MeshStandardMaterial({
    color: BENCH_METAL,
    roughness: 0.5,
    metalness: 0.3,
  });
  const binGeometry = new THREE.CylinderGeometry(0.26, 0.22, 0.9, 12);
  const binMaterial = new THREE.MeshStandardMaterial({
    color: TRASH_BIN,
    roughness: 0.6,
  });

  for (const x of [-84, -60, 62, 86, 110]) {
    if (nearBuilding(x)) continue;
    const bench = new THREE.Group();
    bench.position.set(x, 0, BENCH_Z);
    const seat = new THREE.Mesh(seatGeometry, wood);
    seat.position.y = 0.5;
    const back = new THREE.Mesh(backGeometry, wood);
    back.position.set(0, 0.85, -0.22);
    bench.add(seat, back);
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(legGeometry, metal);
      leg.position.set(side * 0.95, 0.25, 0);
      bench.add(leg);
    }
    bench.traverse((node) => {
      if (node instanceof THREE.Mesh) node.castShadow = true;
    });
    group.add(bench);

    const bin = new THREE.Mesh(binGeometry, binMaterial);
    bin.position.set(x + 1.7, 0.45, BENCH_Z);
    bin.castShadow = true;
    group.add(bin);
  }
  return group;
}

/** Neighbouring blocks behind the office, with varied heights and a roof trim. */
function buildNeighbours(): THREE.Group {
  const group = new THREE.Group();
  const trimMaterial = new THREE.MeshStandardMaterial({
    color: BUILDING_TRIM,
    roughness: 0.7,
  });
  for (let i = 0; i < 14; i++) {
    const height = 8 + ((i * 37) % 13);
    const x = -126 + i * 19;
    const z = -42 - (i % 2) * 6;
    const block = new THREE.Mesh(
      new THREE.BoxGeometry(13, height, 12),
      new THREE.MeshStandardMaterial({
        color: NEIGHBOUR_COLORS[i % NEIGHBOUR_COLORS.length],
        roughness: 0.8,
      }),
    );
    block.position.set(x, height / 2, z);
    block.castShadow = true;
    block.receiveShadow = true;

    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(13.4, 0.35, 12.4),
      trimMaterial,
    );
    trim.position.set(x, height + 0.17, z);
    group.add(block, trim);
  }
  return group;
}

/** Street scene around the office: ground, road, pavements, greenery, street furniture and neighbouring blocks. */
export function buildEnvironment(): THREE.Group {
  const random = seededRandom(SEED);
  const group = new THREE.Group();
  group.add(
    buildGround(random),
    buildRoad(),
    buildTrees(random),
    buildPlanters(random),
    buildLamps(),
    buildFurniture(),
    buildNeighbours(),
  );
  return group;
}
