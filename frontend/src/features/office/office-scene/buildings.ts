import * as THREE from "three";

import type { PresenceStatus } from "../presence/types";
import {
  AREA_DEPTH,
  CHAIR_OFFSET,
  CHAIR_SIZE,
  DESK_TOP_SIZE,
  type DeskSpot,
  type FloorArea,
  partitionsOf,
  planFloor,
} from "./floor-plan";
import { createLabel, createTeamSign } from "./labels";
import { DEPARTMENTS, type SceneZone } from "./layout";
import {
  BUILDING_FACADE,
  BUILDING_TRIM,
  CHAIR_COLOR,
  DESK_COLOR,
  DESK_FREE_COLOR,
  DESK_LEG_COLOR,
  GLASS_COLOR,
  HIGHLIGHT_COLOR,
  HOVER_COLOR,
  MUTED_AREA_COLOR,
  PLATE_COLOR,
  SCREEN_COLOR,
  SCREEN_LIT_COLOR,
  SLAB_COLOR,
  TEAM_COLORS,
  WINDOW_FRAME,
  WINDOW_GLASS,
} from "./palette";
import { headcountText } from "./scene-filters";

/**
 * Taller than a real storey: from the overview, the people of the back row
 * must be seen under the floor above.
 */
export const FLOOR_HEIGHT = 7.5;
export const BUILDING_DEPTH = 11;
const PLINTH_HEIGHT = 0.45;
const WINDOW_PITCH = 3;
const PANE_HEIGHT = 5.9;
const DOOR_WIDTH = 2.2;
const DOOR_HEIGHT = 2.6;
/** Height of the floor surface above the base of its storey. */
export const SURFACE = 0.27;

/** Whether a person with this presence status has a figure in the building: in the office, or status unknown. */
export function isInBuilding(status: PresenceStatus | undefined): boolean {
  return status === undefined || status === "office";
}

/**
 * Whether a person counts as present today: in the office, working remotely,
 * or with an unknown status. Remote work is work, so it is not an absence.
 */
export function isPresent(status: PresenceStatus | undefined): boolean {
  return isInBuilding(status) || status === "remote";
}

export type BuildingSpec = {
  name: string;
  x: number;
  width: number;
  floors: number;
};

/** One building, one floor per department, wide enough for 12 desks a row. */
export const BUILDINGS: BuildingSpec[] = [
  { name: "Siège social", x: 0, width: 32, floors: DEPARTMENTS.length },
];

/**
 * Floors that receive a zone, in zone order: zone i goes to FLOOR_SLOTS[i].
 * One department per floor of the head office (see layout.DEPARTMENTS).
 */
export const FLOOR_SLOTS: { building: number; floor: number }[] =
  DEPARTMENTS.map((_, floor) => ({ building: 0, floor }));

/**
 * Hidden marker over an occupied desk, shown when that person is picked in
 * the presence list. `focus` is the desk position the camera flies to.
 */
export type DeskMarkerData = {
  markerFor: string;
  focus: { x: number; y: number; z: number };
};

/** Objects the scene needs to highlight a building, stored on its group. */
export type BuildingParts = {
  buildingIndex: number;
  /** Ground halo under the building, shown on hover and selection. */
  halo: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  /** Window glass, which gets an emissive tint on hover and selection. */
  paneMaterial: THREE.MeshStandardMaterial;
};

export type OfficeTexts = {
  /** Said of a team with nobody to show: it depends on the reader's rights. */
  emptyTeam: string;
  /**
   * Whether a desk without an occupant is really free. False for a reader who
   * does not see everyone: somebody they cannot see may sit there.
   */
  showsFreeDesks: boolean;
};

/** Builds every building, each floor carrying its zone when it has one. */
export function buildOffice(
  zones: SceneZone[],
  texts: OfficeTexts,
): THREE.Group {
  const group = new THREE.Group();
  BUILDINGS.forEach((spec, buildingIndex) => {
    group.add(buildBuilding(spec, buildingIndex, zones, texts));
  });
  return group;
}

/**
 * Opens the buildings above a floor, so the camera looks straight into it.
 * Null closes them again. The roof counts as the floor above the last one.
 */
export function cutAbove(office: THREE.Object3D, floor: number | null): void {
  office.traverse((node) => {
    const level = node.userData.storey as number | undefined;
    if (level !== undefined) node.visible = floor === null || level <= floor;
  });
}

/** Invisible pick volumes of every building under root, one per building. */
export function collectPickTargets(root: THREE.Object3D): THREE.Object3D[] {
  const targets: THREE.Object3D[] = [];
  root.traverse((node) => {
    if (node.userData.pickable === true) targets.push(node);
  });
  return targets;
}

function zoneOnFloor(
  buildingIndex: number,
  floor: number,
  zones: SceneZone[],
): SceneZone | undefined {
  const slot = FLOOR_SLOTS.findIndex(
    (candidate) =>
      candidate.building === buildingIndex && candidate.floor === floor,
  );
  return slot >= 0 ? zones[slot] : undefined;
}

function buildBuilding(
  spec: BuildingSpec,
  buildingIndex: number,
  zones: SceneZone[],
  texts: OfficeTexts,
): THREE.Group {
  const group = new THREE.Group();
  group.name = spec.name;
  const topY = spec.floors * FLOOR_HEIGHT;

  const trimMaterial = new THREE.MeshStandardMaterial({
    color: BUILDING_TRIM,
    roughness: 0.7,
  });
  const facadeMaterial = new THREE.MeshStandardMaterial({
    color: BUILDING_FACADE,
    roughness: 0.85,
  });
  const frameMaterial = new THREE.MeshStandardMaterial({
    color: WINDOW_FRAME,
    roughness: 0.6,
  });
  const slabMaterial = new THREE.MeshStandardMaterial({
    color: SLAB_COLOR,
    roughness: 0.7,
  });
  const paneMaterial = new THREE.MeshStandardMaterial({
    color: WINDOW_GLASS,
    roughness: 0.4,
    emissive: HOVER_COLOR,
    emissiveIntensity: 0,
  });

  group.add(
    perimeter(
      spec.x,
      spec.width + 1.2,
      BUILDING_DEPTH + 1.2,
      PLINTH_HEIGHT,
      0,
      trimMaterial,
    ),
  );

  // Each storey is a group of its own, so that cutAbove can lift it away.
  for (let floor = 0; floor < spec.floors; floor++) {
    const storey = new THREE.Group();
    storey.userData.storey = floor;
    const baseY = floor * FLOOR_HEIGHT;
    const zone = zoneOnFloor(buildingIndex, floor, zones);
    storey.add(floorSlab(spec, baseY, slabMaterial));
    storey.add(floorPlate(spec, baseY));
    storey.add(sideGlass(spec, baseY));
    storey.add(pilasters(spec, baseY, facadeMaterial));
    storey.add(backWindows(spec, baseY, paneMaterial, frameMaterial));

    const tag = createLabel(`Étage ${floor + 1}`, {
      size: 13,
      dark: true,
      role: "overview",
    });
    tag.position.set(spec.x + spec.width / 2 + 2.6, baseY + 3, 5);
    storey.add(tag);

    if (zone) storey.add(buildZone(spec, zone, baseY, texts));
    group.add(storey);
  }
  group.add(entrance(spec));

  const roof = new THREE.Group();
  roof.userData.storey = spec.floors;
  roof.add(
    perimeter(
      spec.x,
      spec.width + 0.8,
      BUILDING_DEPTH + 0.8,
      0.35,
      topY,
      trimMaterial,
    ),
  );
  const name = createLabel(spec.name, {
    size: 16,
    dark: true,
    role: "overview",
  });
  name.position.set(spec.x, topY + 1.6, 0);
  roof.add(name);
  group.add(roof);

  // Ground halo, highlighted on hover and selection.
  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(spec.width + 6, BUILDING_DEPTH + 6),
    new THREE.MeshBasicMaterial({
      color: HOVER_COLOR,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.set(spec.x, 0.04, 0);
  group.add(halo);

  // Invisible pick volume, so the whole building is clickable, not only its edges.
  const hitHeight = topY + 1.2;
  const hitbox = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width + 1.5, hitHeight, BUILDING_DEPTH + 1.5),
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );
  hitbox.position.set(spec.x, hitHeight / 2, 0);
  hitbox.userData = { buildingIndex, pickable: true };
  group.add(hitbox);

  const parts: BuildingParts = { buildingIndex, halo, paneMaterial };
  group.userData = { ...parts };
  return group;
}

/**
 * Four bars forming a rectangular frame, so the middle stays open. They cast no
 * shadow: on the lawn, the outline of an open frame reads as a drawing.
 * `baseY` is the bottom of the frame; `centreX` the building's x position.
 */
function perimeter(
  centreX: number,
  width: number,
  depth: number,
  height: number,
  baseY: number,
  material: THREE.Material,
  thickness = 0.5,
): THREE.Group {
  const group = new THREE.Group();
  const alongX = new THREE.BoxGeometry(width, height, thickness);
  const alongZ = new THREE.BoxGeometry(thickness, height, depth);
  const y = baseY + height / 2;

  for (const z of [depth / 2 - thickness / 2, -(depth / 2 - thickness / 2)]) {
    const bar = new THREE.Mesh(alongX, material);
    bar.position.set(centreX, y, z);
    bar.receiveShadow = true;
    group.add(bar);
  }
  for (const x of [width / 2 - thickness / 2, -(width / 2 - thickness / 2)]) {
    const bar = new THREE.Mesh(alongZ, material);
    bar.position.set(centreX + x, y, 0);
    bar.receiveShadow = true;
    group.add(bar);
  }
  return group;
}

/** Pillars at the four corners of a storey. */
function pilasters(
  spec: BuildingSpec,
  baseY: number,
  material: THREE.Material,
): THREE.Group {
  const group = new THREE.Group();
  const geometry = new THREE.BoxGeometry(0.5, FLOOR_HEIGHT, 0.5);
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      const column = new THREE.Mesh(geometry, material);
      column.position.set(
        spec.x + (x * spec.width) / 2,
        baseY + FLOOR_HEIGHT / 2,
        (z * BUILDING_DEPTH) / 2,
      );
      group.add(column);
    }
  }
  return group;
}

/**
 * Windows on the back face only. The front stays open, like a doll's house:
 * panes there would stand between the reader and the people.
 */
function backWindows(
  spec: BuildingSpec,
  baseY: number,
  paneMaterial: THREE.MeshStandardMaterial,
  frameMaterial: THREE.MeshStandardMaterial,
): THREE.Group {
  const span = spec.width - 1.5;
  const columns = Math.max(3, Math.round(span / WINDOW_PITCH));
  const step = span / columns;
  const paneWidth = step * 0.8;
  const y = baseY + SURFACE + 0.6 + PANE_HEIGHT / 2;

  const panes = new THREE.InstancedMesh(
    new THREE.BoxGeometry(paneWidth, PANE_HEIGHT, 0.06),
    paneMaterial,
    columns,
  );
  const frames = new THREE.InstancedMesh(
    new THREE.BoxGeometry(paneWidth + 0.2, PANE_HEIGHT + 0.2, 0.08),
    frameMaterial,
    columns,
  );
  const matrix = new THREE.Matrix4();
  const back = -BUILDING_DEPTH / 2;
  for (let column = 0; column < columns; column++) {
    const x = spec.x - span / 2 + step * (column + 0.5);
    panes.setMatrixAt(column, matrix.makeTranslation(x, y, back + 0.04));
    frames.setMatrixAt(column, matrix.makeTranslation(x, y, back));
  }

  // Their shadow covers the lawn behind, where those of the desks would float.
  frames.castShadow = true;
  const group = new THREE.Group();
  group.add(panes, frames);
  return group;
}

/**
 * Doorway on the front face (+z, facing the road): a step and two glass leaves
 * standing open, so that nothing hides the desks behind them.
 */
function entrance(spec: BuildingSpec): THREE.Group {
  const group = new THREE.Group();
  const front = BUILDING_DEPTH / 2 + 0.6;

  const step = new THREE.Mesh(
    new THREE.BoxGeometry(DOOR_WIDTH + 0.8, PLINTH_HEIGHT / 2, 1.2),
    new THREE.MeshStandardMaterial({ color: SLAB_COLOR, roughness: 0.8 }),
  );
  step.position.set(spec.x, PLINTH_HEIGHT / 4, front + 0.6);
  step.receiveShadow = true;
  group.add(step);

  const leafMaterial = new THREE.MeshStandardMaterial({
    color: GLASS_COLOR,
    roughness: 0.2,
    transparent: true,
    opacity: 0.5,
  });
  const leaf = new THREE.BoxGeometry(0.08, DOOR_HEIGHT, DOOR_WIDTH / 2);
  for (const side of [-1, 1]) {
    const mesh = new THREE.Mesh(leaf, leafMaterial);
    mesh.position.set(
      spec.x + (side * DOOR_WIDTH) / 2,
      PLINTH_HEIGHT + DOOR_HEIGHT / 2,
      front + DOOR_WIDTH / 4,
    );
    group.add(mesh);
  }
  return group;
}

function floorSlab(
  spec: BuildingSpec,
  baseY: number,
  material: THREE.Material,
): THREE.Group {
  return perimeter(
    spec.x,
    spec.width + 0.4,
    BUILDING_DEPTH + 0.4,
    0.25,
    baseY,
    material,
  );
}

/** Solid floor: each storey hides the one below, so only its own people show on it. */
function floorPlate(spec: BuildingSpec, baseY: number): THREE.Mesh {
  const plate = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width - 0.1, 0.1, BUILDING_DEPTH - 0.1),
    new THREE.MeshStandardMaterial({ color: PLATE_COLOR, roughness: 0.9 }),
  );
  plate.position.set(spec.x, baseY + SURFACE - 0.05, 0);
  plate.receiveShadow = true;
  return plate;
}

/** A hint of glass on the two sides of a storey. */
function sideGlass(spec: BuildingSpec, baseY: number): THREE.Group {
  const group = new THREE.Group();
  const height = FLOOR_HEIGHT - 0.25;
  const material = new THREE.MeshStandardMaterial({
    color: GLASS_COLOR,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    roughness: 0.2,
  });
  const geometry = new THREE.BoxGeometry(0.04, height, BUILDING_DEPTH - 0.5);
  for (const x of [-1, 1]) {
    const pane = new THREE.Mesh(geometry, material);
    pane.position.set(
      spec.x + (x * spec.width) / 2,
      baseY + 0.25 + height / 2,
      0,
    );
    // Same as the back windows, on the side away from the sun.
    pane.castShadow = x < 0;
    group.add(pane);
  }
  return group;
}

/** Content of a floor: one area per team, its desks, and the partitions between areas. */
function buildZone(
  spec: BuildingSpec,
  zone: SceneZone,
  baseY: number,
  texts: OfficeTexts,
): THREE.Group {
  const group = new THREE.Group();
  const plan = planFloor(zone, spec.width);

  for (const area of plan.areas) group.add(teamArea(spec, area, baseY, texts));

  const partitionMaterial = new THREE.MeshStandardMaterial({
    color: GLASS_COLOR,
    transparent: true,
    opacity: 0.45,
    roughness: 0.2,
  });
  const depth = AREA_DEPTH.front - AREA_DEPTH.back;
  for (const x of partitionsOf(plan)) {
    const partition = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 1.1, depth),
      partitionMaterial,
    );
    partition.position.set(
      spec.x + x,
      baseY + SURFACE + 0.55,
      (AREA_DEPTH.front + AREA_DEPTH.back) / 2,
    );
    group.add(partition);
  }

  for (const spot of plan.spots) {
    group.add(workstation(spec, spot, baseY, texts));
    if (spot.desk.occupant)
      group.add(
        deskMarker(spot.desk.occupant.id, spec.x + spot.x, spot.z, baseY),
      );
  }
  return group;
}

/** Carpet in the colour of the team, its border, and the sign in front of it. */
function teamArea(
  spec: BuildingSpec,
  area: FloorArea,
  baseY: number,
  texts: OfficeTexts,
): THREE.Group {
  const group = new THREE.Group();
  const empty = area.headcount.total === 0;
  const color = empty ? MUTED_AREA_COLOR : TEAM_COLORS[area.team];
  const depth = AREA_DEPTH.front - AREA_DEPTH.back;
  const x = spec.x + area.centre;
  const z = (AREA_DEPTH.front + AREA_DEPTH.back) / 2;

  const layers = [
    { inset: 0, opacity: empty ? 0.35 : 0.75, y: 0.01 },
    { inset: 0.24, opacity: 1, y: 0.02 },
  ];
  layers.forEach((layer, index) => {
    const carpet = new THREE.Mesh(
      new THREE.PlaneGeometry(area.width - layer.inset, depth - layer.inset),
      new THREE.MeshStandardMaterial({
        // The inner layer is the colour washed out towards the floor's white.
        color:
          index === 0
            ? color
            : new THREE.Color(PLATE_COLOR).lerp(
                new THREE.Color(color),
                empty ? 0.12 : 0.24,
              ),
        transparent: layer.opacity < 1,
        opacity: layer.opacity,
        roughness: 0.95,
      }),
    );
    carpet.rotation.x = -Math.PI / 2;
    carpet.position.set(x, baseY + SURFACE + layer.y, z);
    carpet.receiveShadow = true;
    group.add(carpet);
  });

  const sign = createTeamSign({
    title: area.label,
    detail: headcountText(area.headcount, texts.emptyTeam),
    color,
    muted: empty,
    maxWorldWidth: area.width,
  });
  // Stands on the front edge of the floor, over the corridor: below the front
  // row, and above the people of the floor underneath.
  sign.position.set(x, baseY + 0.02, BUILDING_DEPTH / 2 + 0.3);
  sign.center.set(0.5, 0);
  group.add(sign);
  return group;
}

/** Beam and ring over a desk, hidden until its occupant is picked. */
function deskMarker(
  personId: string,
  x: number,
  z: number,
  baseY: number,
): THREE.Group {
  const marker = new THREE.Group();
  marker.visible = false;
  const data: DeskMarkerData = {
    markerFor: personId,
    focus: { x, y: baseY + 1, z },
  };
  marker.userData = data;

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.15, 3.6, 28, 1, true),
    new THREE.MeshBasicMaterial({
      color: HIGHLIGHT_COLOR,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  beam.position.set(x, baseY + SURFACE + 1.8, z - 0.45);
  marker.add(beam);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.15, 1.4, 40),
    new THREE.MeshBasicMaterial({
      color: HIGHLIGHT_COLOR,
      side: THREE.DoubleSide,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(x, baseY + SURFACE + 0.04, z - 0.45);
  marker.add(ring);

  return marker;
}

/** Desk markers under root, keyed by the id of the person they point at. */
export function collectDeskMarkers(
  root: THREE.Object3D,
): Map<string, THREE.Object3D> {
  const markers = new Map<string, THREE.Object3D>();
  root.traverse((node) => {
    const id = (node.userData as Partial<DeskMarkerData>).markerFor;
    if (typeof id === "string") markers.set(id, node);
  });
  return markers;
}

/**
 * A workstation: desk on two legs, screen on its foot, keyboard, and a chair
 * with a backrest. A free one is pale, its screen folded away, with "Libre"
 * over it up close.
 */
function workstation(
  spec: BuildingSpec,
  { desk, x, z }: DeskSpot,
  baseY: number,
  texts: OfficeTexts,
): THREE.Group {
  const free = desk.occupant === null;
  const group = new THREE.Group();
  group.position.set(spec.x + x, baseY + SURFACE, z);

  const wood = new THREE.MeshStandardMaterial({
    color: free ? DESK_FREE_COLOR : DESK_COLOR,
    roughness: 0.6,
  });
  const metal = new THREE.MeshStandardMaterial({
    color: DESK_LEG_COLOR,
    roughness: 0.5,
  });
  const fabric = new THREE.MeshStandardMaterial({
    color: free ? DESK_LEG_COLOR : CHAIR_COLOR,
    roughness: 0.8,
  });
  const box = (
    material: THREE.Material,
    [width, height, depth]: [number, number, number],
    [atX, atY, atZ]: [number, number, number],
  ) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, depth),
      material,
    );
    mesh.position.set(atX, atY, atZ);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  const { x: width, z: depth } = DESK_TOP_SIZE;
  box(wood, [width, 0.09, depth], [0, 0.72, 0]);
  for (const side of [-1, 1])
    box(metal, [0.07, 0.68, depth - 0.15], [side * (width / 2 - 0.1), 0.34, 0]);

  // The chair stands where the occupant sits, behind the desk.
  box(fabric, [CHAIR_SIZE, 0.1, CHAIR_SIZE], [0, 0.42, -CHAIR_OFFSET]);
  box(
    fabric,
    [CHAIR_SIZE, 0.75, 0.09],
    [0, 0.82, -CHAIR_OFFSET - CHAIR_SIZE / 2 - 0.12],
  );
  box(metal, [0.1, 0.38, 0.1], [0, 0.19, -CHAIR_OFFSET]);

  if (free) {
    if (texts.showsFreeDesks) {
      const label = createLabel("Libre", {
        size: 12,
        role: "name",
        maxWorldWidth: 1.6,
      });
      label.position.set(0, 1.4, 0);
      group.add(label);
    }
    return group;
  }

  // The screen is lit while its occupant is at the office. It stands at the
  // side, so it does not hide the person from the front.
  const working = desk.occupant?.status === "office";
  const bezel = new THREE.MeshStandardMaterial({
    color: SCREEN_COLOR,
    roughness: 0.4,
  });
  const screenX = -0.42;
  box(bezel, [0.66, 0.42, 0.05], [screenX, 1.08, 0.18]);
  box(metal, [0.08, 0.14, 0.08], [screenX, 0.82, 0.2]);
  const lit = new THREE.Mesh(
    new THREE.PlaneGeometry(0.6, 0.36),
    new THREE.MeshBasicMaterial({
      color: working ? SCREEN_LIT_COLOR : SCREEN_COLOR,
    }),
  );
  lit.position.set(screenX, 1.08, 0.15);
  lit.rotation.y = Math.PI;
  group.add(lit);
  box(metal, [0.5, 0.03, 0.17], [0.12, 0.78, -0.18]);

  return group;
}
