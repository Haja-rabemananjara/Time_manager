import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { FLOOR_HEIGHT } from "./buildings";
import {
  CLOSE_VIEW_DISTANCE,
  floorAt,
  isDrawn,
  isLabelShown,
  labelViewFor,
  screenScale,
  updateLabelVisibility,
} from "./label-visibility";
import { createLabel } from "./labels";

/** Camera looking at a point on a floor, from a given distance straight above. */
function cameraAbove(floor: number, distance: number) {
  const target = new THREE.Vector3(0, floor * FLOOR_HEIGHT + 1, 0);
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, target.y + distance, 0);
  return { camera, target };
}

describe("floorAt", () => {
  it("maps heights to floor indices, starting at the ground floor", () => {
    expect(floorAt(0)).toBe(0);
    expect(floorAt(1.9)).toBe(0);
    expect(floorAt(FLOOR_HEIGHT + 1.9)).toBe(1);
    expect(floorAt(2 * FLOOR_HEIGHT + 0.1)).toBe(2);
  });

  it("never goes below the ground floor", () => {
    expect(floorAt(-3)).toBe(0);
  });
});

describe("isLabelShown", () => {
  const far = { close: false, floor: 1 };
  const focused = { close: true, floor: 1 };
  const unfocused = { close: true, floor: null };

  it("shows every label from afar", () => {
    expect(isLabelShown("overview", 0, far)).toBe(true);
    expect(isLabelShown("detail", 2, far)).toBe(true);
  });

  it("hides overview labels up close, focused or not", () => {
    expect(isLabelShown("overview", 1, focused)).toBe(false);
    expect(isLabelShown("overview", 1, unfocused)).toBe(false);
  });

  it("keeps detail labels up close only on the focused floor", () => {
    expect(isLabelShown("detail", 1, focused)).toBe(true);
    expect(isLabelShown("detail", 0, focused)).toBe(false);
    expect(isLabelShown("detail", 2, focused)).toBe(false);
  });

  it("keeps every detail label up close when no floor is focused", () => {
    expect(isLabelShown("detail", 0, unfocused)).toBe(true);
    expect(isLabelShown("detail", 2, unfocused)).toBe(true);
  });

  it("keeps people's names for the close view, where they do not overlap", () => {
    expect(isLabelShown("name", 1, far)).toBe(false);
    expect(isLabelShown("name", 1, focused)).toBe(true);
    expect(isLabelShown("name", 0, focused)).toBe(false);
    expect(isLabelShown("name", 0, unfocused)).toBe(true);
  });

  it("always shows labels without a role", () => {
    expect(isLabelShown(undefined, 0, focused)).toBe(true);
  });
});

describe("labelViewFor", () => {
  it("counts the floor view (about 33) as close and the presets (60+) as far", () => {
    const near = cameraAbove(1, 33);
    expect(labelViewFor(near.camera, near.target, 1)).toEqual({
      close: true,
      floor: 1,
    });
    const away = cameraAbove(0, 62);
    expect(labelViewFor(away.camera, away.target, null).close).toBe(false);
  });

  it("switches at CLOSE_VIEW_DISTANCE", () => {
    const edge = cameraAbove(0, CLOSE_VIEW_DISTANCE);
    expect(labelViewFor(edge.camera, edge.target, 0).close).toBe(false);
    const inside = cameraAbove(0, CLOSE_VIEW_DISTANCE - 0.01);
    expect(labelViewFor(inside.camera, inside.target, 0).close).toBe(true);
  });

  it("takes the focused floor from the scene, not from the target height", () => {
    // A pan can push the target below the floor it frames.
    const { camera, target } = cameraAbove(1, 30);
    target.y = FLOOR_HEIGHT - 0.5;
    expect(labelViewFor(camera, target, 1).floor).toBe(1);
  });
});

describe("isDrawn", () => {
  it("is false when the object or any ancestor is hidden", () => {
    const parent = new THREE.Group();
    const child = new THREE.Object3D();
    parent.add(child);
    expect(isDrawn(child)).toBe(true);
    child.visible = false;
    expect(isDrawn(child)).toBe(false);
    child.visible = true;
    parent.visible = false;
    expect(isDrawn(child)).toBe(false);
  });
});

describe("updateLabelVisibility", () => {
  /** Overview label, status label on floor 0, walker on floor 1 and a caption. */
  function buildScene() {
    const root = new THREE.Group();
    const name = createLabel("Siège social", { role: "overview" });
    name.position.y = 3 * FLOOR_HEIGHT + 2.6;
    const ground = createLabel("Hugo · Absent", { role: "detail" });
    ground.position.y = 1.9;
    // A walker seated on floor 1: its name floats above the next floor line,
    // so the floor must come from the figure, not from the label.
    const walker = new THREE.Group();
    walker.userData.personId = "adam";
    walker.position.y = FLOOR_HEIGHT + 0.27;
    const upstairs = createLabel("Adam", { role: "detail" });
    upstairs.position.y = FLOOR_HEIGHT - 0.2;
    walker.add(upstairs);
    const caption = createLabel("Bureau de Adam");
    caption.position.y = FLOOR_HEIGHT + 3.9;
    root.add(name, ground, walker, caption);
    root.updateMatrixWorld(true);
    return { root, name, ground, walker, upstairs, caption };
  }

  it("keeps only the focused floor, plus the caption, up close", () => {
    const { root, name, ground, upstairs, caption } = buildScene();
    const { camera, target } = cameraAbove(1, 24);
    updateLabelVisibility(root, camera, target, 1);
    expect(name.visible).toBe(false);
    expect(ground.visible).toBe(false);
    expect(upstairs.visible).toBe(true);
    expect(caption.visible).toBe(true);
  });

  it("places a walker's name on the floor of its feet", () => {
    const { root, upstairs } = buildScene();
    expect(floorAt(upstairs.getWorldPosition(new THREE.Vector3()).y)).toBe(2);
    const { camera, target } = cameraAbove(2, 24);
    updateLabelVisibility(root, camera, target, 2);
    expect(upstairs.visible).toBe(false);
  });

  it("hides only overview labels when zoomed in without a focused floor", () => {
    const { root, name, ground, upstairs } = buildScene();
    const { camera, target } = cameraAbove(1, 30);
    updateLabelVisibility(root, camera, target, null);
    expect([name.visible, ground.visible, upstairs.visible]).toEqual([
      false,
      true,
      true,
    ]);
  });

  it("shows everything again once the camera moves away", () => {
    const { root, name, ground, upstairs } = buildScene();
    const near = cameraAbove(1, 24);
    updateLabelVisibility(root, near.camera, near.target, 1);
    const away = cameraAbove(0, 62);
    updateLabelVisibility(root, away.camera, away.target, null);
    expect([name.visible, ground.visible, upstairs.visible]).toEqual([
      true,
      true,
      true,
    ]);
  });

  it("leaves the visibility of unlabelled parents alone", () => {
    const { root, walker } = buildScene();
    walker.visible = false;
    const { camera, target } = cameraAbove(0, 62);
    updateLabelVisibility(root, camera, target, null);
    expect(walker.visible).toBe(false);
  });
});

describe("screenScale", () => {
  it("keeps a label at the same size on screen whatever the distance", () => {
    // Same angle on screen: twice as far means twice as big in the world.
    const near = screenScale({ width: 40, height: 20 }, 30, 34, 600, 100);
    const far = screenScale({ width: 40, height: 20 }, 60, 34, 600, 100);
    expect(far.x).toBeCloseTo(near.x * 2, 6);
    expect(near.x / near.y).toBeCloseTo(2, 6);
  });

  it("never gets wider than its room in the scene, so neighbours do not overlap", () => {
    const scale = screenScale({ width: 200, height: 20 }, 150, 34, 600, 3);
    expect(scale.x).toBe(3);
    expect(scale.y).toBeCloseTo(0.3, 6);
  });
});
