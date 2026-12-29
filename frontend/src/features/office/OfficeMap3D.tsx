import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import { SegmentedControl } from "@/components/shared/SegmentedControl";
import {
  type Desk,
  type DeskFilter,
  countDesks,
  filterDesks,
  occupantText,
} from "@/features/office/office-model";

type View = "3d" | "plan";

const FILTER_OPTIONS: { value: DeskFilter; label: string }[] = [
  { value: "all", label: "Tous" },
  { value: "free", label: "Libres" },
  { value: "taken", label: "Occupés" },
];

const VIEW_OPTIONS: { value: View; label: string }[] = [
  { value: "3d", label: "3D" },
  { value: "plan", label: "Plan 2D" },
];

// ---------------------------------------------------------------------------
// 3D scene. Everything here is created by createOfficeScene and released by
// its dispose(): renderer, geometries, materials, textures, listeners.
// ---------------------------------------------------------------------------

const COLOR = {
  background: 0xf4f1ea,
  floor: 0xe6e0d2,
  wall: 0xd8d0bd,
  deskFree: 0x9fd3b0,
  deskTaken: 0xe2b184,
  deskLeg: 0x5b5b5b,
  screen: 0x25292e,
  chair: 0x4a6b8a,
  skin: 0xd9b99b,
  selected: 0x2f6fb3,
  hover: 0x666666,
};

/** Desk slots laid out as 3 rows of 4, on the room's floor plane. */
const COLUMNS = [-4.5, -1.5, 1.5, 4.5];
const ROWS = [-3, 0, 3];
/** Height of a seated figure's group, on top of the chair seat. */
const FIGURE_BASE_Y = 0.54;

/** Maps a pole label to a stable figure colour, so teams read at a glance. */
const POLE_COLORS = [0x3b82f6, 0x10b981, 0xf59e0b, 0xa855f7, 0xef4444];
function figureColor(pole: string): number {
  let hash = 0;
  for (const char of pole) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return POLE_COLORS[hash % POLE_COLORS.length];
}

type DeskEntry = {
  deskId: string;
  group: THREE.Group;
  pad: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
  figure: THREE.Group | null;
  base: number;
};

type SceneHandle = {
  /** Shows only the desks in `visibleIds` and highlights `selectedId`. */
  setState: (
    visibleIds: ReadonlySet<string>,
    selectedId: string | null,
  ) => void;
  dispose: () => void;
};

type SceneOptions = {
  desks: Desk[];
  onPick: (deskId: string) => void;
};

/** Generic seated figure: a capsule body, a round head, no features. */
function buildFigure(color: number): THREE.Group {
  const figure = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.2, 0.42, 4, 12),
    new THREE.MeshStandardMaterial({ color, roughness: 0.7 }),
  );
  body.position.y = 0.5;
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.17, 16, 12),
    new THREE.MeshStandardMaterial({ color: COLOR.skin, roughness: 0.6 }),
  );
  head.position.y = 1.08;
  figure.add(body, head);
  return figure;
}

/** Floating text sprite with the occupant's name. */
function buildLabel(text: string): THREE.Sprite | null {
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 80;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.beginPath();
  ctx.roundRect(4, 8, canvas.width - 8, canvas.height - 16, 16);
  ctx.fill();
  ctx.fillStyle = "#1f2937";
  ctx.font = "600 34px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, canvas.width / 2, canvas.height / 2, canvas.width - 32);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, depthTest: false }),
  );
  sprite.scale.set(2.4, 0.5, 1);
  sprite.renderOrder = 1;
  return sprite;
}

function buildRoom(scene: THREE.Scene) {
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 12),
    new THREE.MeshStandardMaterial({ color: COLOR.floor, roughness: 0.95 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;

  const wallMaterial = new THREE.MeshStandardMaterial({ color: COLOR.wall });
  const back = new THREE.Mesh(
    new THREE.BoxGeometry(16, 2.2, 0.15),
    wallMaterial,
  );
  back.position.set(0, 1.1, -6);
  const left = new THREE.Mesh(
    new THREE.BoxGeometry(0.15, 2.2, 12),
    wallMaterial,
  );
  left.position.set(-8, 1.1, 0);
  scene.add(floor, back, left);
}

/** Builds one desk: top, legs, screen, chair, and an occupant when taken. */
function buildDesk(
  desk: Desk,
  position: THREE.Vector3,
  shared: { leg: THREE.BoxGeometry; legMaterial: THREE.MeshStandardMaterial },
): DeskEntry {
  const group = new THREE.Group();
  group.position.copy(position);

  const padMaterial = new THREE.MeshStandardMaterial({
    color: desk.occupant ? COLOR.deskTaken : COLOR.deskFree,
    roughness: 0.6,
  });
  const pad = new THREE.Mesh(new THREE.BoxGeometry(2, 0.08, 1.1), padMaterial);
  pad.position.y = 0.75;
  pad.castShadow = true;
  pad.receiveShadow = true;
  pad.userData.deskId = desk.id;

  const legOffsets: [number, number][] = [
    [-0.9, -0.45],
    [0.9, -0.45],
    [-0.9, 0.45],
    [0.9, 0.45],
  ];
  const legs = legOffsets.map(([x, z]) => {
    const leg = new THREE.Mesh(shared.leg, shared.legMaterial);
    leg.position.set(x, 0.37, z);
    return leg;
  });

  const screen = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.55, 0.05),
    new THREE.MeshStandardMaterial({ color: COLOR.screen }),
  );
  screen.position.set(0, 1.1, -0.35);

  const seat = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.08, 0.55),
    new THREE.MeshStandardMaterial({ color: COLOR.chair }),
  );
  seat.position.set(0, 0.5, 0.75);
  const backrest = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.6, 0.08),
    new THREE.MeshStandardMaterial({ color: COLOR.chair }),
  );
  backrest.position.set(0, 0.85, 0.98);

  group.add(pad, ...legs, screen, seat, backrest);

  let figure: THREE.Group | null = null;
  if (desk.occupant) {
    figure = buildFigure(figureColor(desk.occupant.pole));
    figure.position.set(0, FIGURE_BASE_Y, 0.75);
    group.add(figure);
    const label = buildLabel(desk.occupant.name);
    if (label) {
      label.position.set(0, 2.05, 0.75);
      group.add(label);
    }
  }

  return { deskId: desk.id, group, pad, figure, base: FIGURE_BASE_Y };
}

function createOfficeScene(
  container: HTMLElement,
  { desks, onPick }: SceneOptions,
): SceneHandle {
  // Throws when WebGL is unavailable; the caller then shows the 2D plan.
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;

  const canvas = renderer.domElement;
  // Decorative: the 2D plan carries the same information for keyboard users.
  canvas.setAttribute("aria-hidden", "true");
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLOR.background);

  const initialWidth = Math.max(container.clientWidth, 1);
  const initialHeight = Math.max(container.clientHeight, 1);
  renderer.setSize(initialWidth, initialHeight);
  const camera = new THREE.PerspectiveCamera(
    42,
    initialWidth / initialHeight,
    0.1,
    100,
  );
  camera.position.set(0, 11, 13);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.minDistance = 7;
  controls.maxDistance = 24;
  controls.maxPolarAngle = Math.PI * 0.48;
  controls.target.set(0, 0.5, 0);
  controls.update();

  scene.add(new THREE.AmbientLight(0xffffff, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(5, 12, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  scene.add(sun);

  buildRoom(scene);

  const shared = {
    leg: new THREE.BoxGeometry(0.08, 0.74, 0.08),
    legMaterial: new THREE.MeshStandardMaterial({ color: COLOR.deskLeg }),
  };
  const entries = desks.map((desk) => {
    const column = COLUMNS[desk.index % COLUMNS.length];
    const row = ROWS[Math.floor(desk.index / COLUMNS.length) % ROWS.length];
    const entry = buildDesk(desk, new THREE.Vector3(column, 0, row), shared);
    scene.add(entry.group);
    return entry;
  });
  const pads = entries.map((entry) => entry.pad);

  let visibleIds: ReadonlySet<string> = new Set(desks.map((desk) => desk.id));
  let selectedId: string | null = null;
  let hoveredId: string | null = null;

  const applyPadStates = () => {
    for (const entry of entries) {
      const { material } = entry.pad;
      if (entry.deskId === selectedId) {
        material.emissive.setHex(COLOR.selected);
      } else if (entry.deskId === hoveredId) {
        material.emissive.setHex(COLOR.hover);
      } else {
        material.emissive.setHex(0x000000);
      }
    }
  };

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  /** Desk under the pointer, among the desks currently shown. */
  const pickAt = (event: PointerEvent): string | null => {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster
      .intersectObjects(pads, false)
      .find((match) => visibleIds.has(match.object.userData.deskId));
    return hit ? (hit.object.userData.deskId as string) : null;
  };

  let pressX = 0;
  let pressY = 0;
  const handlePointerMove = (event: PointerEvent) => {
    const id = pickAt(event);
    if (id !== hoveredId) {
      hoveredId = id;
      canvas.style.cursor = id ? "pointer" : "";
      applyPadStates();
    }
  };
  const handlePointerDown = (event: PointerEvent) => {
    pressX = event.clientX;
    pressY = event.clientY;
  };
  const handlePointerUp = (event: PointerEvent) => {
    // A drag is an orbit gesture, not a click on a desk.
    const moved = Math.hypot(event.clientX - pressX, event.clientY - pressY);
    if (moved > 6) return;
    const id = pickAt(event);
    if (id) onPick(id);
  };
  const handlePointerLeave = () => {
    hoveredId = null;
    canvas.style.cursor = "";
    applyPadStates();
  };
  canvas.addEventListener("pointermove", handlePointerMove);
  canvas.addEventListener("pointerdown", handlePointerDown);
  canvas.addEventListener("pointerup", handlePointerUp);
  canvas.addEventListener("pointerleave", handlePointerLeave);

  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  const startedAt = performance.now();
  let frameId = 0;
  const tick = () => {
    frameId = requestAnimationFrame(tick);
    const time = (performance.now() - startedAt) / 1000;
    if (!reducedMotion) {
      // Seated figures breathe and turn their head slowly.
      entries.forEach((entry, phase) => {
        if (!entry.figure || !entry.group.visible) return;
        entry.figure.position.y =
          entry.base + Math.sin(time * 2 + phase) * 0.012;
        entry.figure.rotation.y = Math.sin(time * 0.6 + phase) * 0.35;
      });
    }
    controls.update();
    renderer.render(scene, camera);
  };
  tick();

  const resizeObserver = new ResizeObserver(() => {
    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  });
  resizeObserver.observe(container);

  return {
    setState(nextVisible, nextSelected) {
      visibleIds = nextVisible;
      selectedId = nextSelected;
      for (const entry of entries) {
        entry.group.visible = visibleIds.has(entry.deskId);
      }
      applyPadStates();
    },
    dispose() {
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      canvas.removeEventListener("pointermove", handlePointerMove);
      canvas.removeEventListener("pointerdown", handlePointerDown);
      canvas.removeEventListener("pointerup", handlePointerUp);
      canvas.removeEventListener("pointerleave", handlePointerLeave);
      controls.dispose();

      scene.traverse((object) => {
        if (object instanceof THREE.Sprite) {
          object.material.map?.dispose();
          object.material.dispose();
        } else if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material)
            ? object.material
            : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
      shared.leg.dispose();
      shared.legMaterial.dispose();

      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

// ---------------------------------------------------------------------------
// 2D plan: the same desks and filters, drawn as SVG.
// ---------------------------------------------------------------------------

const PLAN_WIDTH = 800;
const PLAN_HEIGHT = 480;
const CELL_WIDTH = (PLAN_WIDTH - 40) / COLUMNS.length;
const CELL_HEIGHT = (PLAN_HEIGHT - 40) / ROWS.length;

function initialsOf(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function PlanView({
  desks,
  selectedId,
  onSelect,
}: {
  desks: Desk[];
  selectedId: string | null;
  onSelect: (deskId: string) => void;
}) {
  return (
    <svg viewBox={`0 0 ${PLAN_WIDTH} ${PLAN_HEIGHT}`} className="h-auto w-full">
      <rect
        x={20}
        y={20}
        width={PLAN_WIDTH - 40}
        height={PLAN_HEIGHT - 40}
        rx={12}
        className="fill-muted stroke-border"
      />
      {desks.map((desk) => {
        const column = desk.index % COLUMNS.length;
        const row = Math.floor(desk.index / COLUMNS.length);
        const x = 20 + column * CELL_WIDTH + (CELL_WIDTH - 130) / 2;
        const y = 20 + row * CELL_HEIGHT + (CELL_HEIGHT - 70) / 2;
        const taken = Boolean(desk.occupant);
        const selected = desk.id === selectedId;
        const describe = `Poste ${desk.index + 1} : ${occupantText(desk)}`;
        return (
          <g
            key={desk.id}
            role="button"
            tabIndex={0}
            aria-label={describe}
            aria-pressed={selected}
            className="cursor-pointer outline-none focus-visible:opacity-80"
            onClick={() => onSelect(desk.id)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onSelect(desk.id);
              }
            }}
          >
            <rect
              x={x}
              y={y}
              width={130}
              height={70}
              rx={10}
              strokeWidth={selected ? 3 : 1.5}
              className={
                taken
                  ? "fill-amber-100 stroke-amber-700"
                  : "fill-emerald-100 stroke-emerald-600"
              }
            />
            <text
              x={x + 12}
              y={y + 22}
              className="fill-foreground text-[13px] font-medium"
            >
              Poste {desk.index + 1}
            </text>
            <text
              x={x + 12}
              y={y + 50}
              className="fill-foreground text-[18px] font-semibold"
            >
              {taken && desk.occupant
                ? initialsOf(desk.occupant.name)
                : "Libre"}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

function supportsWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

export function OfficeMap3D({ desks }: Readonly<{ desks: Desk[] }>) {
  const [view, setView] = useState<View>(() =>
    supportsWebGL() ? "3d" : "plan",
  );
  const [filter, setFilter] = useState<DeskFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SceneHandle | null>(null);

  const shown = useMemo(() => filterDesks(desks, filter), [desks, filter]);
  const visibleIds = useMemo(() => new Set(shown.map((d) => d.id)), [shown]);
  const counts = useMemo(() => countDesks(desks), [desks]);
  const selected = desks.find((desk) => desk.id === selectedId) ?? null;

  // Build the scene for the current desks; tear it down on change/unmount.
  useEffect(() => {
    if (view !== "3d") return;
    const container = containerRef.current;
    if (!container) return;
    let handle: SceneHandle;
    try {
      handle = createOfficeScene(container, {
        desks,
        onPick: setSelectedId,
      });
    } catch {
      // The container is not managed by React, so write the notice here.
      container.textContent =
        "La vue 3D n'est pas disponible sur ce navigateur. Utilisez le plan 2D.";
      return;
    }
    sceneRef.current = handle;
    return () => {
      handle.dispose();
      sceneRef.current = null;
    };
  }, [view, desks]);

  // Filters and selection are pushed to the live scene without rebuilding it.
  useEffect(() => {
    sceneRef.current?.setState(visibleIds, selectedId);
  }, [view, desks, visibleIds, selectedId]);

  return (
    <section aria-labelledby="office-map-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" id="office-map-heading">
          {counts.total} postes · {counts.free} libres · {counts.taken} occupés
        </p>
        <div className="flex flex-wrap gap-2">
          <SegmentedControl
            label="Filtrer les postes"
            value={filter}
            options={FILTER_OPTIONS}
            onChange={setFilter}
          />
          <SegmentedControl
            label="Mode d'affichage"
            value={view}
            options={VIEW_OPTIONS}
            onChange={setView}
          />
        </div>
      </div>

      {view === "3d" ? (
        <div
          ref={containerRef}
          className="h-[440px] w-full overflow-hidden rounded-xl border bg-card"
        />
      ) : (
        <div
          role="group"
          aria-label="Plan du bureau"
          className="rounded-xl border bg-card p-4"
        >
          <PlanView
            desks={shown}
            selectedId={selectedId}
            onSelect={setSelectedId}
          />
        </div>
      )}

      <p aria-live="polite" className="text-sm">
        {selected ? (
          <>
            <span className="font-medium">Poste {selected.index + 1}</span>
            {" — "}
            {occupantText(selected)}
          </>
        ) : (
          <span className="text-muted-foreground">
            Sélectionnez un poste pour voir son occupant.
          </span>
        )}
      </p>
    </section>
  );
}
