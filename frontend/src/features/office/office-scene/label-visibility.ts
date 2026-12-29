import * as THREE from "three";

import { FLOOR_HEIGHT } from "./buildings";

/**
 * What a label describes, which decides when it is shown up close.
 * - overview: building name and floor tags. They help from afar and only
 *   clutter a close view, so they are hidden there.
 * - detail: anything that belongs to one floor (team signs). When a floor is in focus (a service or a
 *   desk was picked), only that floor keeps them up close, so the floors above
 *   and below don't bleed through.
 * - name: the name over a person. Like a detail up close, but hidden from afar,
 *   where names would overlap: the badge stays, and the tooltip gives the name.
 * Labels without a role (the "Bureau de X" caption) are always shown.
 */
export type LabelRole = "overview" | "detail" | "name";

/**
 * Camera-to-target distance under which the view counts as close. The presets
 * sit between 49 and 75; the floor view sits near 31 and the desk view near 18.
 */
export const CLOSE_VIEW_DISTANCE = 40;

/** Floor index of a height in the scene, never below the ground floor. */
export function floorAt(y: number): number {
  return Math.max(0, Math.floor(y / FLOOR_HEIGHT));
}

/**
 * Close or not, and the floor in focus. The focused floor is chosen by the
 * scene (focusFloor, desk focus), not read from the camera, so orbiting
 * over that floor never switches its labels off. Null when no floor
 * was picked, for instance after zooming in from a preset.
 */
export type LabelView = { close: boolean; floor: number | null };

/** Whether a label with this role, on this floor, is shown for this view. */
export function isLabelShown(
  role: LabelRole | undefined,
  labelFloor: number,
  view: LabelView,
): boolean {
  if (role === undefined) return true;
  if (!view.close) return role !== "name";
  if (role === "overview") return false;
  return view.floor === null || labelFloor === view.floor;
}

/** Close or not, from the camera's distance to its target. */
export function labelViewFor(
  camera: THREE.Camera,
  target: THREE.Vector3,
  focusedFloor: number | null,
): LabelView {
  return {
    close: camera.position.distanceTo(target) < CLOSE_VIEW_DISTANCE,
    floor: focusedFloor,
  };
}

/**
 * Object whose height says which floor a label belongs to. A walker's name
 * floats well above its head, close to the floor above, so its feet (the
 * figure, which carries a personId) are used instead. Other labels sit low
 * enough over their own floor to use their own height.
 */
function floorAnchor(label: THREE.Object3D): THREE.Object3D {
  const parent = label.parent;
  return parent && typeof parent.userData.personId === "string"
    ? parent
    : label;
}

/** Whether an object and all its ancestors are visible, so it is actually drawn. */
export function isDrawn(object: THREE.Object3D): boolean {
  for (let node: THREE.Object3D | null = object; node; node = node.parent) {
    if (!node.visible) return false;
  }
  return true;
}

const worldPosition = new THREE.Vector3();

/**
 * Shows or hides every labelled sprite under root for the current camera.
 * Called before each render, so it follows zooms, fly-tos and walkers climbing
 * the stair. A label only sets its own visibility, never its parent's, so it
 * doesn't fight the desk markers or the walkers' own visibility.
 */
export function updateLabelVisibility(
  root: THREE.Object3D,
  camera: THREE.Camera,
  target: THREE.Vector3,
  focusedFloor: number | null,
): void {
  const view = labelViewFor(camera, target, focusedFloor);
  root.traverse((node) => {
    const role = node.userData.labelRole as LabelRole | undefined;
    if (role === undefined) return;
    // The world height is only needed to compare floors.
    const needsFloor = view.close && view.floor !== null && role !== "overview";
    const floor = needsFloor
      ? floorAt(floorAnchor(node).getWorldPosition(worldPosition).y)
      : 0;
    node.visible = isLabelShown(role, floor, view);
  });
}

/** Size of a label on screen, in CSS pixels, with its room in the scene. */
export type ScreenSize = {
  width: number;
  height: number;
  /** In scene units. Omitted: no limit. */
  maxWorldWidth?: number;
};

/** Scale, in scene units, that gives a label its size on screen at a distance. */
export function screenScale(
  { width, height }: { width: number; height: number },
  distance: number,
  fov: number,
  viewportHeight: number,
  maxWorldWidth = Infinity,
): { x: number; y: number } {
  const visibleHeight =
    2 * distance * Math.tan(THREE.MathUtils.degToRad(fov) / 2);
  const unitsPerPixel = Math.min(
    visibleHeight / viewportHeight,
    maxWorldWidth / width,
  );
  return { x: width * unitsPerPixel, y: height * unitsPerPixel };
}

const parentScale = new THREE.Vector3();

/** Keeps every sized sprite under root readable: same size on screen from anywhere. */
export function updateLabelScales(
  root: THREE.Object3D,
  camera: THREE.PerspectiveCamera,
  viewportHeight: number,
): void {
  root.traverse((node) => {
    const size = node.userData.screenSize as ScreenSize | undefined;
    if (!size || !node.visible) return;
    const distance = node
      .getWorldPosition(worldPosition)
      .distanceTo(camera.position);
    const scale = screenScale(
      size,
      distance,
      camera.fov,
      viewportHeight,
      size.maxWorldWidth,
    );
    const parent = node.parent ? node.parent.getWorldScale(parentScale).x : 1;
    node.scale.set(scale.x / parent, scale.y / parent, 1);
  });
}
