import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import type { Desk } from "../office-model";
import {
  BUILDINGS,
  type BuildingParts,
  type DeskMarkerData,
  FLOOR_HEIGHT,
  FLOOR_SLOTS,
  buildOffice,
  collectDeskMarkers,
  collectPickTargets,
  cutAbove,
} from "./buildings";
import { disposeTree } from "./dispose";
import { buildEnvironment } from "./environment";
import { planFloor } from "./floor-plan";
import {
  floorAt,
  isDrawn,
  updateLabelScales,
  updateLabelVisibility,
} from "./label-visibility";
import { type SceneZone, type TeamKey, buildZones } from "./layout";
import { prefersReducedMotion } from "./motion";
import { FOG_COLOR, HOVER_COLOR, SELECTED_COLOR, SKY_COLOR } from "./palette";
import { type SceneScope, emptyTeamText } from "./scene-rights";
import { createWalkerSet, personIdOf, planSeats } from "./walkers";

export type CameraPreset = "overview" | "isometric" | "top" | "front";

export type OfficeSceneOptions = {
  /** Called when the user clicks a building (its index) or empty ground (null). */
  onBuildingSelect?: (index: number | null) => void;
  /** Called when the user clicks a figure in the scene, with its account id. */
  onPersonSelect?: (personId: string) => void;
  /** Called when the pointer reaches or leaves a figure. */
  onPersonHover?: (hover: PersonHover | null) => void;
};

/** A figure under the pointer, and the point above its head in CSS pixels. */
export type PersonHover = {
  personId: string;
  x: number;
  y: number;
  /** On the right half of the scene, where the room is on the left. */
  onRight: boolean;
};

export type OfficeScene = {
  /**
   * Replaces the office content for the given desks. The street stays. The
   * scope tells an empty team from one the reader has no right to see.
   */
  setDesks: (desks: Desk[], scope: SceneScope) => void;
  /** Dims everyone who is not in the set, progressively. Null lights everyone. */
  setLitPeople: (ids: ReadonlySet<string> | null) => void;
  /** Adapts the camera and renderer to a new size in CSS pixels. */
  resize: (width: number, height: number) => void;
  /** Selects a building from outside the canvas, for instance from the panel or keyboard buttons. */
  setSelectedBuilding: (index: number | null) => void;
  /** Animates the camera to a preset view. */
  moveCamera: (preset: CameraPreset) => void;
  /** Animates the camera to frame one building, by its index in BUILDINGS. */
  focusBuilding: (index: number) => void;
  /**
   * Opens the building above a floor and flies to it, ground floor being 0:
   * to the area of one team when it is given, to the whole floor otherwise.
   */
  focusFloor: (building: number, floor: number, team?: TeamKey) => void;
  /**
   * Lights the marker over this person's desk and flies to it, or clears the
   * marker for null. Returns false when the person has no desk in the plan.
   */
  setHighlightedPerson: (personId: string | null) => boolean;
  /** Moves the camera towards (factor < 1) or away from (factor > 1) the target. */
  zoomBy: (factor: number) => void;
  /** Slowly orbits the camera around the target (panoramic view). */
  setAutoRotate: (enabled: boolean) => void;
  /** Releases everything the scene created, including the canvas. */
  dispose: () => void;
};

type CameraView = { position: THREE.Vector3; target: THREE.Vector3 };

/** Camera views. Copied before use, never mutated. */
const PRESET_VIEWS: Record<Exclude<CameraPreset, "top">, CameraView> = {
  // Framed on the single head office (32 wide, five floors, 37.5 high). Low
  // enough to see the back row of each floor under the floor above.
  overview: {
    position: new THREE.Vector3(0, 36, 72),
    target: new THREE.Vector3(0, 18, 0),
  },
  isometric: {
    position: new THREE.Vector3(55, 43, 67),
    target: new THREE.Vector3(0, 16.5, 0),
  },
  front: {
    position: new THREE.Vector3(0, 24.5, 80),
    target: new THREE.Vector3(0, 18.5, 0),
  },
};

const CLICK_TOLERANCE_PX = 6;
/** Above the head and the badge of a seated figure, in scene units. */
const HEAD_HEIGHT = 3.4;

const toCss = (hex: number) => `#${hex.toString(16).padStart(6, "0")}`;

const easeInOut = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

/** Vertical gradient for the sky. Returns null when no 2D canvas is available. */
function createSkyTexture(): THREE.CanvasTexture | null {
  const canvas = document.createElement("canvas");
  canvas.width = 4;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const gradient = ctx.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, toCss(SKY_COLOR));
  gradient.addColorStop(1, toCss(FOG_COLOR));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 4, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

type Tween = {
  fromPosition: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toPosition: THREE.Vector3;
  toTarget: THREE.Vector3;
  startedAt: number;
  duration: number;
};

/**
 * Creates the 3D office in a container: renderer, street, lights, and an
 * orbit camera (drag to rotate, wheel to zoom, no sideways sliding; two
 * fingers on a touch screen).
 * Buildings are clickable and highlight on hover. Rendering happens on demand:
 * a frame loop runs only during camera animations and auto-rotation.
 */
export function createOfficeScene(
  container: HTMLElement,
  options: OfficeSceneOptions = {},
): OfficeScene {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const canvas = renderer.domElement;
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  const sky = createSkyTexture();
  scene.background = sky ?? new THREE.Color(SKY_COLOR);
  scene.fog = new THREE.Fog(FOG_COLOR, 170, 380);

  const home = PRESET_VIEWS.overview;
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 600);
  camera.position.copy(home.position);
  camera.lookAt(home.target);

  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(home.target);
  // Rotation and zoom only: the office can never slide out of the frame.
  controls.enablePan = false;
  controls.minDistance = 10;
  controls.maxDistance = 130;
  controls.maxPolarAngle = Math.PI / 2.05;
  controls.rotateSpeed = 0.7;
  controls.zoomSpeed = 0.9;
  controls.autoRotateSpeed = 0.6;
  // On a phone, one finger scrolls the page and two fingers turn and zoom:
  // otherwise whoever swipes over the office stays stuck on it.
  controls.touches = { ONE: null, TWO: THREE.TOUCH.DOLLY_ROTATE };
  canvas.style.touchAction = "pan-y";
  controls.update();

  // Lights: a soft sky light, a warm sun casting shadows, and a cool fill from behind.
  const hemisphere = new THREE.HemisphereLight(0xffffff, 0x94a3b8, 1.5);
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.3);
  sun.position.set(45, 85, 55);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -60;
  sun.shadow.camera.right = 60;
  sun.shadow.camera.top = 50;
  sun.shadow.camera.bottom = -50;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 300;
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.02;
  const fill = new THREE.DirectionalLight(0xdbeafe, 0.5);
  fill.position.set(-60, 40, -30);
  scene.add(hemisphere, sun, fill);

  scene.add(buildEnvironment());
  const office = new THREE.Group();
  scene.add(office);
  // Figures walk in from the street and sit at their desks. They live apart from
  // the building, so that a refresh of the desks does not restart their walks.
  const walkerGroup = new THREE.Group();
  scene.add(walkerGroup);
  const walkers = createWalkerSet(walkerGroup, prefersReducedMotion);

  let pickTargets: THREE.Object3D[] = [];
  let deskMarkers = new Map<string, THREE.Object3D>();
  let highlightedPerson: string | null = null;
  let hoveredPerson: string | null = null;
  let hoveredIndex: number | null = null;
  let selectedIndex: number | null = null;
  let tween: Tween | null = null;
  let frameId = 0;
  // Floor picked through focusFloor or a desk focus, null after a preset.
  let focusedFloor: number | null = null;
  let viewportHeight = 1;

  // Every frame goes through here, so the labels follow the camera: up close,
  // only the focused floor keeps its labels.
  const render = () => {
    updateLabelVisibility(scene, camera, controls.target, focusedFloor);
    updateLabelScales(scene, camera, viewportHeight);
    renderer.render(scene, camera);
  };

  /** Puts a floor in focus and opens the building above it. Null closes it again. */
  const focusOn = (floor: number | null) => {
    focusedFloor = floor;
    cutAbove(office, floor);
    walkers.setTopFloor(floor);
  };

  /** Pushes hover and selection to the building groups: halo on the ground, tint on the glass. */
  const applyHighlights = () => {
    for (const child of office.children) {
      const parts = child.userData as Partial<BuildingParts>;
      if (
        parts.buildingIndex === undefined ||
        !parts.halo ||
        !parts.paneMaterial
      )
        continue;
      const selected = parts.buildingIndex === selectedIndex;
      const hovered = parts.buildingIndex === hoveredIndex;
      parts.halo.material.color.setHex(selected ? SELECTED_COLOR : HOVER_COLOR);
      parts.halo.material.opacity = selected ? 0.34 : hovered ? 0.16 : 0;
      parts.paneMaterial.emissive.setHex(
        selected ? SELECTED_COLOR : HOVER_COLOR,
      );
      parts.paneMaterial.emissiveIntensity = selected
        ? 0.35
        : hovered
          ? 0.14
          : 0;
    }
    canvas.style.cursor =
      hoveredIndex !== null || hoveredPerson !== null ? "pointer" : "";
    render();
  };

  const select = (index: number | null, notify: boolean) => {
    if (index === selectedIndex) return;
    selectedIndex = index;
    applyHighlights();
    if (notify) options.onBuildingSelect?.(index);
  };

  // ----- Camera animation -------------------------------------------------

  /** Runs animations and auto-rotation, one frame at a time. Stops when idle. */
  const frame = (now: number) => {
    frameId = 0;
    if (tween) {
      const t = THREE.MathUtils.clamp(
        (now - tween.startedAt) / tween.duration,
        0,
        1,
      );
      const k = easeInOut(t);
      camera.position.lerpVectors(tween.fromPosition, tween.toPosition, k);
      controls.target.lerpVectors(tween.fromTarget, tween.toTarget, k);
      if (t >= 1) tween = null;
    }
    // Walkers keep the loop going while they walk or hop, then it stops.
    const walking = walkers.update(now);
    controls.update();
    render();
    if (tween || controls.autoRotate || walking) requestLoop();
  };

  const requestLoop = () => {
    if (frameId === 0) frameId = requestAnimationFrame(frame);
  };

  /** Animates the camera to a position and target. Jumps straight there when motion is reduced. */
  const flyTo = (
    position: THREE.Vector3,
    target: THREE.Vector3,
    duration: number,
  ) => {
    dropHover();
    if (prefersReducedMotion()) {
      tween = null;
      camera.position.copy(position);
      controls.target.copy(target);
      controls.update();
      walkers.update(performance.now());
      render();
      return;
    }
    tween = {
      fromPosition: camera.position.clone(),
      fromTarget: controls.target.clone(),
      toPosition: position.clone(),
      toTarget: target.clone(),
      startedAt: performance.now(),
      duration,
    };
    requestLoop();
  };

  // Any user gesture takes over from a running animation.
  const onControlsStart = () => {
    tween = null;
  };

  const onControlsChange = () => {
    // The camera moved under the pointer: the tooltip would point elsewhere.
    dropHover();
    render();
  };

  controls.addEventListener("start", onControlsStart);
  controls.addEventListener("change", onControlsChange);

  // ----- Picking ----------------------------------------------------------

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  /** Points the raycaster at the pointer. False while the canvas has no size. */
  const aim = (event: PointerEvent): boolean => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return false;
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, camera);
    return true;
  };

  /** Index of the building under the pointer, or null over the ground. */
  const buildingAt = (event: PointerEvent): number | null => {
    if (!aim(event)) return null;
    const hit = raycaster.intersectObjects(pickTargets, false)[0];
    return hit ? (hit.object.userData.buildingIndex as number) : null;
  };

  /** Account id of the figure under the pointer, or null. Figures take precedence over buildings. */
  const personAt = (event: PointerEvent): string | null => {
    if (!aim(event)) return null;
    // The raycaster ignores `visible`: skip labels hidden by updateLabelVisibility.
    const hit = raycaster
      .intersectObjects(walkers.roots(), true)
      .find((h) => isDrawn(h.object));
    return personIdOf(hit?.object);
  };

  /** Point above a figure's head on screen, in CSS pixels from the canvas corner. */
  const overHead = (personId: string): PersonHover | null => {
    const root = walkers
      .roots()
      .find((figure) => figure.userData.personId === personId);
    if (!root) return null;
    const rect = canvas.getBoundingClientRect();
    const point = root.getWorldPosition(new THREE.Vector3());
    point.y += HEAD_HEIGHT;
    point.project(camera);
    return {
      personId,
      x: ((point.x + 1) / 2) * rect.width,
      y: ((1 - point.y) / 2) * rect.height,
      onRight: point.x > 0,
    };
  };

  const hoverPerson = (personId: string | null) => {
    hoveredPerson = personId;
    walkers.setHovered(personId);
    options.onPersonHover?.(personId === null ? null : overHead(personId));
  };

  /** Function declaration: the camera code above calls it. */
  function dropHover() {
    if (hoveredPerson !== null) hoverPerson(null);
  }

  let pressX = 0;
  let pressY = 0;
  const onPointerDown = (event: PointerEvent) => {
    pressX = event.clientX;
    pressY = event.clientY;
  };
  const onPointerMove = (event: PointerEvent) => {
    // A pressed button means an orbit gesture: no hover while dragging.
    if (event.buttons !== 0) return;
    const personId = personAt(event);
    const index = personId === null ? buildingAt(event) : null;
    const personChanged = personId !== hoveredPerson;
    if (personChanged) hoverPerson(personId);
    if (index !== hoveredIndex || personChanged) {
      hoveredIndex = index;
      applyHighlights();
    }
  };
  const onPointerLeave = () => {
    if (hoveredIndex === null && hoveredPerson === null) return;
    hoveredIndex = null;
    dropHover();
    applyHighlights();
  };
  const onPointerUp = (event: PointerEvent) => {
    // A drag is a camera gesture, not a selection.
    const moved = Math.hypot(event.clientX - pressX, event.clientY - pressY);
    if (moved > CLICK_TOLERANCE_PX) return;
    const personId = personAt(event);
    if (personId !== null) {
      options.onPersonSelect?.(personId);
      return;
    }
    select(buildingAt(event), true);
  };
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("pointerup", onPointerUp);

  // ----- Public API -------------------------------------------------------

  let zones: SceneZone[] = [];

  const setDesks = (desks: Desk[], scope: SceneScope) => {
    disposeTree(office);
    office.clear();
    zones = buildZones(desks);
    office.add(
      buildOffice(zones, {
        emptyTeam: emptyTeamText(scope),
        showsFreeDesks: scope === "company",
      }),
    );
    cutAbove(office, focusedFloor);
    pickTargets = collectPickTargets(office);
    deskMarkers = collectDeskMarkers(office);
    // Presence refreshes every minute: keep the picked person's marker lit.
    const marker = highlightedPerson
      ? deskMarkers.get(highlightedPerson)
      : undefined;
    if (marker) marker.visible = true;
    walkers.setSeats(planSeats(zones), performance.now());
    walkers.update(performance.now());
    requestLoop();
    applyHighlights();
  };

  const setLitPeople = (ids: ReadonlySet<string> | null) => {
    walkers.setLit(ids, performance.now());
    requestLoop();
  };

  const resize = (width: number, height: number) => {
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    viewportHeight = height;
    render();
  };

  /**
   * Plan of one floor, seen from straight above: the one in focus, or the top
   * one. Seen through each other, the floors could not be read.
   */
  const showFloorPlan = () => {
    const [spec] = BUILDINGS;
    const floor = focusedFloor ?? spec.floors - 1;
    const floorY = floor * FLOOR_HEIGHT;
    focusOn(floor);
    flyTo(
      new THREE.Vector3(spec.x, floorY + 37, 0.51),
      new THREE.Vector3(spec.x, floorY, 0.5),
      900,
    );
  };

  const moveCamera = (preset: CameraPreset) => {
    if (preset === "top") {
      showFloorPlan();
      return;
    }
    const view = PRESET_VIEWS[preset];
    focusOn(null);
    flyTo(view.position, view.target, 900);
  };

  /** Frames a building from the front, a little above its roof, looking at its middle. */
  const focusBuilding = (index: number) => {
    const spec = BUILDINGS[index];
    if (!spec) return;
    const height = spec.floors * FLOOR_HEIGHT;
    const target = new THREE.Vector3(spec.x, height * 0.49, 0);
    const position = new THREE.Vector3(
      spec.x,
      height,
      Math.max(47, height * 1.7),
    );
    focusOn(null);
    flyTo(position, target, 900);
  };

  /** Frames one floor, or the area of one team on it, from above the front. */
  const focusFloor = (building: number, floor: number, team?: TeamKey) => {
    const spec = BUILDINGS[building];
    if (!spec || floor < 0 || floor >= spec.floors) return;
    const zone =
      zones[
        FLOOR_SLOTS.findIndex(
          (slot) => slot.building === building && slot.floor === floor,
        )
      ];
    const area =
      zone &&
      planFloor(zone, spec.width).areas.find((item) => item.team === team);
    const x = spec.x + (area?.centre ?? 0);
    // Wide enough for the area, without getting so close that the context is
    // lost, and under CLOSE_VIEW_DISTANCE so the names stay readable.
    const distance = Math.min(
      36,
      Math.max(20, (area?.width ?? spec.width) * 1.25),
    );
    const floorY = floor * FLOOR_HEIGHT;
    focusOn(floor);
    flyTo(
      new THREE.Vector3(x, floorY + distance * 0.62, distance * 0.82),
      new THREE.Vector3(x, floorY + 1, -0.5),
      900,
    );
  };

  const setHighlightedPerson = (personId: string | null): boolean => {
    for (const marker of deskMarkers.values()) marker.visible = false;
    highlightedPerson = personId;
    // The figure hops once when picked, from the scene or from the list.
    walkers.setSelected(personId, performance.now());
    requestLoop();
    const marker = personId ? deskMarkers.get(personId) : undefined;
    if (!marker) {
      render();
      return false;
    }
    marker.visible = true;
    const { focus } = marker.userData as DeskMarkerData;
    focusOn(floorAt(focus.y));
    flyTo(
      new THREE.Vector3(focus.x, focus.y + 9, focus.z + 15),
      new THREE.Vector3(focus.x, focus.y, focus.z),
      900,
    );
    render();
    return true;
  };

  const zoomBy = (factor: number) => {
    const offset = camera.position.clone().sub(controls.target);
    const distance = THREE.MathUtils.clamp(
      offset.length() * factor,
      controls.minDistance,
      controls.maxDistance,
    );
    const position = controls.target
      .clone()
      .add(offset.normalize().multiplyScalar(distance));
    flyTo(position, controls.target.clone(), 380);
  };

  const setAutoRotate = (enabled: boolean) => {
    controls.autoRotate = enabled && !prefersReducedMotion();
    if (controls.autoRotate) requestLoop();
  };

  const setSelectedBuilding = (index: number | null) => {
    select(index, false);
  };

  // First frame with the overview camera; the desks arrive through setDesks.
  render();

  return {
    setDesks,
    setLitPeople,
    resize,
    setSelectedBuilding,
    moveCamera,
    focusBuilding,
    focusFloor,
    setHighlightedPerson,
    zoomBy,
    setAutoRotate,
    dispose() {
      if (frameId !== 0) cancelAnimationFrame(frameId);
      frameId = 0;
      tween = null;
      controls.removeEventListener("start", onControlsStart);
      controls.removeEventListener("change", onControlsChange);
      controls.dispose();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("pointerup", onPointerUp);
      walkers.dispose();
      disposeTree(scene);
      sky?.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
