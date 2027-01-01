import * as THREE from "three";

import { type BadgeInfo, createBadge, shortName } from "./badges";
import { createLabel } from "./labels";
import {
  HAIR_COLORS,
  NEUTRAL_RING_COLOR,
  PANTS_COLOR,
  SHIRT_COLOR,
  SHOE_COLOR,
  SKIN_COLORS,
} from "./palette";

const PERSON_SCALE = 1.25;

/** Just above the head of a seated figure. The badge stands there, the name on it. */
const BADGE_Y = 2.05;
/** Room for a name between two desks, in scene units. */
const MAX_NAME_WIDTH = 3.2;
/** What is left of a figure, its ring and its badge when a filter leaves it out. */
const DIMMED = 0.16;

/** Model units before PERSON_SCALE. The origin is on the floor, under the feet. */
const HIP_HEIGHT = 0.6;
const LEG_SEGMENT = 0.3;
const SHOULDER_HEIGHT = 1.15;
const ARM_LENGTH = 0.55;
/** Lowers the body when seated, so the hips rest on the chair seat. */
const SIT_LOWER = -0.2;
/** Leg and arm swing while walking, in radians. */
const LEG_SWING = 0.5;
const ARM_SWING = 0.35;
const KNEE_BEND = 0.6;

const SIDES = [-1, 1] as const;

/** Grey that absent figures are washed towards. */
const FADED_TINT = new THREE.Color(0x94a3b8);

/** Toon shading keeps the chibi look: flat colour bands, no specular. */
const toon = (color: number) => new THREE.MeshToonMaterial({ color });

type PersonOptions = {
  name: string;
  /** Picks skin and hair colours, so each person looks a little different. */
  seed: number;
  /** Colour of the ring on the floor: the presence status. Neutral when omitted. */
  ringColor?: number;
  /** Colour of the shirt: the team. */
  shirtColor?: number;
  /** What the marker over the head tells. */
  badge: BadgeInfo;
  /** Raises the badge and the name, for someone seated behind somebody else. */
  badgeLift?: number;
  /** Account id, read back when a figure is picked in the scene. */
  personId?: string;
  /**
   * Drawn faded and grey: the person has a desk here but is away today
   * (remote, leave, unavailable, absent).
   */
  faded?: boolean;
};

/** Pose of a figure. applyPose sets the joint angles from it. */
export type Pose =
  { kind: "stand" } | { kind: "walk"; phase: number } | { kind: "sit" };

/** The joints of one figure. Index 0 is the left side, index 1 the right. */
export type PersonParts = {
  /** Torso, head and limbs: lifted, lowered or bobbed as a whole. */
  body: THREE.Group;
  /** Floor ring: its colour shows hover and selection. */
  ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  hips: THREE.Group[];
  knees: THREE.Group[];
  shoulders: THREE.Group[];
  /** Status, roles and waiting request, over the head. */
  badge: THREE.Sprite;
};

/** A material of a figure with the opacity it has when nothing is filtered. */
type Fadable = { material: THREE.Material; opacity: number };

/**
 * Stylised person: big head, hair, expressive eyes and a light outfit, with
 * jointed legs and arms so that it can walk and sit. Standing height is about
 * 2.4 units before scaling. The origin is on the floor, under the feet. The
 * badge and, up close, the short name stand above the head.
 */
export function createPerson({
  name,
  seed,
  ringColor = NEUTRAL_RING_COLOR,
  shirtColor = SHIRT_COLOR,
  badge: badgeInfo,
  badgeLift = 0,
  personId,
  faded = false,
}: PersonOptions): THREE.Group {
  const group = new THREE.Group();
  group.scale.setScalar(PERSON_SCALE);
  const body = new THREE.Group();
  group.add(body);

  const skin = toon(SKIN_COLORS[seed % SKIN_COLORS.length]);
  const hair = toon(HAIR_COLORS[seed % HAIR_COLORS.length]);
  const shirt = toon(shirtColor);
  const pants = toon(PANTS_COLOR);
  const shoe = toon(SHOE_COLOR);
  const white = toon(0xffffff);
  const cheek = toon(0xfb7185);

  const add = (
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotationX = 0,
    rotationZ = 0,
  ) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rotationX, 0, rotationZ);
    mesh.castShadow = !faded;
    mesh.userData.castsShadow = !faded;
    parent.add(mesh);
    return mesh;
  };

  // Legs: a hip joint at the top, a knee joint halfway, and the shoe at the foot.
  const hips: THREE.Group[] = [];
  const knees: THREE.Group[] = [];
  for (const side of SIDES) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.15, HIP_HEIGHT, 0);
    body.add(hip);
    add(
      hip,
      new THREE.CylinderGeometry(0.12, 0.11, LEG_SEGMENT, 12),
      pants,
      0,
      -LEG_SEGMENT / 2,
      0,
    );

    const knee = new THREE.Group();
    knee.position.set(0, -LEG_SEGMENT, 0);
    hip.add(knee);
    add(
      knee,
      new THREE.CylinderGeometry(0.12, 0.11, LEG_SEGMENT, 12),
      pants,
      0,
      -LEG_SEGMENT / 2,
      0,
    );
    add(
      knee,
      new THREE.BoxGeometry(0.2, 0.14, 0.3),
      shoe,
      0,
      -LEG_SEGMENT + 0.07,
      0.05,
    );

    hips.push(hip);
    knees.push(knee);
  }

  // Torso.
  add(body, new THREE.CylinderGeometry(0.3, 0.26, 0.7, 16), shirt, 0, 0.95, 0);

  // Arms: a shoulder joint per arm, with the hand at its end.
  const shoulders: THREE.Group[] = [];
  for (const side of SIDES) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.4, SHOULDER_HEIGHT, 0);
    shoulder.rotation.z = -side * 0.2;
    body.add(shoulder);
    add(
      shoulder,
      new THREE.CylinderGeometry(0.09, 0.08, ARM_LENGTH, 10),
      skin,
      0,
      -ARM_LENGTH / 2,
      0,
    );
    add(
      shoulder,
      new THREE.SphereGeometry(0.1, 12, 10),
      skin,
      side * 0.05,
      -ARM_LENGTH,
      0.05,
    );
    shoulders.push(shoulder);
  }

  // Oversized head, hair cap and fringe.
  add(body, new THREE.SphereGeometry(0.42, 22, 18), skin, 0, 1.6, 0);
  add(
    body,
    new THREE.SphereGeometry(0.44, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.55),
    hair,
    0,
    1.66,
    -0.02,
  );
  add(
    body,
    new THREE.SphereGeometry(0.2, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
    hair,
    0.1,
    1.8,
    0.27,
    -0.4,
    0,
  );

  // Eyes with a highlight, brows and cheeks.
  for (const side of SIDES) {
    add(
      body,
      new THREE.SphereGeometry(0.085, 14, 12),
      shoe,
      side * 0.15,
      1.58,
      0.36,
    );
    add(
      body,
      new THREE.SphereGeometry(0.028, 8, 6),
      white,
      side * 0.15 + 0.03,
      1.61,
      0.43,
    );
    add(
      body,
      new THREE.BoxGeometry(0.13, 0.03, 0.03),
      hair,
      side * 0.17,
      1.7,
      0.4,
      0,
      -side * 0.2,
    );
    add(
      body,
      new THREE.SphereGeometry(0.07, 10, 8),
      cheek,
      side * 0.25,
      1.48,
      0.33,
    );
  }
  add(
    body,
    new THREE.BoxGeometry(0.1, 0.025, 0.03),
    toon(0x7f1d1d),
    0,
    1.4,
    0.4,
  );

  // Ring on the floor: the presence status colour, neutral while it is unknown.
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.5, 0.64, 32),
    new THREE.MeshBasicMaterial({
      color: ringColor,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  group.add(ring);

  const nameLabel = createLabel(shortName(name), {
    size: 12,
    role: "name",
    maxWorldWidth: MAX_NAME_WIDTH,
  });
  nameLabel.position.set(0, BADGE_Y + badgeLift, 0);
  // Anchored under its own bottom edge, by the height of the badge.
  nameLabel.center.set(0.5, -1.3);
  group.add(nameLabel);

  if (faded) fadeBody(body);

  const badge = placeBadge(group, badgeInfo, badgeLift);
  const parts: PersonParts = { body, ring, hips, knees, shoulders, badge };
  group.userData = { personId, parts, fadables: fadablesOf(group) };
  applyPose(group, { kind: "stand" });
  return group;
}

function placeBadge(
  figure: THREE.Group,
  info: BadgeInfo,
  lift: number,
): THREE.Sprite {
  const badge = createBadge(info);
  badge.position.set(0, BADGE_Y + lift, 0);
  badge.center.set(0.5, 0);
  figure.add(badge);
  return badge;
}

/** Swaps the badge of a figure, which stays where it is. */
export function setBadge(figure: THREE.Group, info: BadgeInfo): void {
  const parts = partsOf(figure);
  figure.remove(parts.badge);
  parts.badge.material.map?.dispose();
  parts.badge.material.dispose();
  parts.badge = placeBadge(figure, info, parts.badge.position.y - BADGE_Y);
  figure.userData.fadables = fadablesOf(figure);
}

function fadablesOf(figure: THREE.Group): Fadable[] {
  const known = new Map(
    ((figure.userData.fadables as Fadable[] | undefined) ?? []).map(
      (fadable) => [fadable.material, fadable.opacity],
    ),
  );
  const materials = new Set<THREE.Material>();
  figure.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Sprite)
      materials.add(object.material as THREE.Material);
  });
  return [...materials].map((material) => ({
    material,
    opacity: known.get(material) ?? material.opacity,
  }));
}

/** How much a figure stands out: 1 in full, 0 dimmed by a filter. */
export function setEmphasis(figure: THREE.Group, emphasis: number): void {
  const factor = THREE.MathUtils.lerp(DIMMED, 1, emphasis);
  for (const { material, opacity } of figure.userData.fadables as Fadable[]) {
    material.opacity = opacity * factor;
    const transparent = material.opacity < 1;
    // Sprites and the ring are always transparent; a body switches.
    if (material instanceof THREE.MeshToonMaterial) {
      if (material.transparent !== transparent) material.needsUpdate = true;
      material.transparent = transparent;
      material.depthWrite = opacity === 1;
    }
  }
  partsOf(figure).body.traverse((object) => {
    if (object.userData.castsShadow) object.castShadow = emphasis > 0.5;
  });
}

/** Washes the body out to a see-through grey, so an absent person reads as away. */
function fadeBody(body: THREE.Group): void {
  const faded = new Set<THREE.Material>();
  body.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const material = object.material as THREE.MeshToonMaterial;
    if (faded.has(material)) return;
    faded.add(material);
    material.color.lerp(FADED_TINT, 0.65);
    material.transparent = true;
    material.opacity = 0.45;
    material.depthWrite = false;
  });
}

/** Joints of a figure made by createPerson. */
export function partsOf(figure: THREE.Object3D): PersonParts {
  return figure.userData.parts as PersonParts;
}

/**
 * Sets the joint angles for a pose. `lift` raises the body, for the short hop
 * shown when a figure is selected. Walking bobs the body with each step.
 */
export function applyPose(figure: THREE.Object3D, pose: Pose, lift = 0): void {
  const { body, hips, knees, shoulders } = partsOf(figure);

  if (pose.kind === "sit") {
    body.position.y = SIT_LOWER + lift;
    hips.forEach((hip) => (hip.rotation.x = -Math.PI / 2));
    knees.forEach((knee) => (knee.rotation.x = Math.PI / 2));
    shoulders.forEach((shoulder) => (shoulder.rotation.x = -0.7));
    return;
  }

  if (pose.kind === "stand") {
    body.position.y = lift;
    hips.forEach((hip) => (hip.rotation.x = 0));
    knees.forEach((knee) => (knee.rotation.x = 0));
    shoulders.forEach((shoulder) => (shoulder.rotation.x = 0));
    return;
  }

  // Walk: the legs swing in opposition, the arms against the legs. A knee
  // bends while its leg swings forward, and the body bobs with each step.
  const swing = Math.sin(pose.phase);
  body.position.y = lift + Math.abs(swing) * 0.04;
  SIDES.forEach((side, index) => {
    // The left leg leads on the positive half-cycle, the right leg on the negative one.
    const hipAngle = swing * LEG_SWING * (side === -1 ? 1 : -1);
    const forward = -hipAngle / LEG_SWING;
    hips[index].rotation.x = hipAngle;
    knees[index].rotation.x = KNEE_BEND * Math.max(0, forward);
    shoulders[index].rotation.x = forward * ARM_SWING;
  });
}
