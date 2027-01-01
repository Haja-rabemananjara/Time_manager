import {
  type Ref,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";

import type { Desk } from "./office-model";
import { PersonTooltip } from "./PersonTooltip";
import {
  type CameraPreset,
  type OfficeScene,
  type PersonHover,
  createOfficeScene,
} from "./office-scene/createOfficeScene";
import type { TeamKey } from "./office-scene/layout";
import type { SceneScope } from "./office-scene/scene-rights";

/** Camera and selection controls the page can call, typically from its toolbar. */
export type OfficeSceneHandle = {
  moveCamera: (preset: CameraPreset) => void;
  /** Frames one building by its index in BUILDINGS. */
  focusBuilding: (index: number) => void;
  /** Frames one floor of a building, ground floor being 0, or one team on it. */
  focusFloor: (building: number, floor: number, team?: TeamKey) => void;
  zoomBy: (factor: number) => void;
  setAutoRotate: (enabled: boolean) => void;
  setSelectedBuilding: (index: number | null) => void;
};

type OfficeScene3DProps = {
  className?: string;
  /** Desks to draw, with their occupants. Memoise it in the parent. */
  desks?: Desk[];
  /** People left lit by the filters, the others being dimmed. Null lights everyone. */
  litPeople?: ReadonlySet<string> | null;
  /** What the reader may see: an area without people is empty, or out of their scope. */
  scope?: SceneScope;
  /** Building highlighted in the scene. The scene follows changes to it. */
  selectedBuilding?: number | null;
  /** Called when the user clicks a building (its index) or the empty ground (null). */
  onSelectBuilding?: (index: number | null) => void;
  /**
   * Account whose desk is marked and framed, typically the employee picked
   * in the presence list. Null clears the marker.
   */
  highlightedPersonId?: string | null;
  /** Called with the account id when the user clicks a walking or seated figure. */
  onSelectPerson?: (personId: string) => void;
  /** Receives the camera and selection controls. */
  ref?: Ref<OfficeSceneHandle>;
};

const NO_DESKS: Desk[] = [];

export const WEBGL_MISSING =
  "La vue 3D n'est pas disponible sur ce navigateur (WebGL désactivé). La liste de présence donne les mêmes informations.";

/**
 * 3D office view: the head office on its street, one area per team on its
 * floor, one workstation per desk. Everybody sits at their desk, faded when
 * they are not at the office, with a marker over the head for their status,
 * their roles and a waiting request. People who arrive while the page is open
 * walk in. `litPeople` dims the others without removing them.
 *
 * Hovering a figure shows who it is, clicking it opens that person. Drag to
 * rotate, wheel to zoom.
 *
 * The scene is created once and released on unmount. Changing `desks` only
 * rebuilds the office content. Camera controls are exposed through `ref`.
 */
export function OfficeScene3D({
  className,
  desks = NO_DESKS,
  litPeople = null,
  scope = "company",
  selectedBuilding = null,
  onSelectBuilding,
  highlightedPersonId = null,
  onSelectPerson,
  ref,
}: OfficeScene3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<OfficeScene | null>(null);
  const [hover, setHover] = useState<PersonHover | null>(null);
  const hoveredOccupant = hover
    ? desks.find((desk) => desk.occupant?.id === hover.personId)?.occupant
    : null;
  const onSelectRef = useRef(onSelectBuilding);
  const onSelectPersonRef = useRef(onSelectPerson);

  useEffect(() => {
    onSelectRef.current = onSelectBuilding;
    onSelectPersonRef.current = onSelectPerson;
  }, [onSelectBuilding, onSelectPerson]);

  useImperativeHandle(
    ref,
    () => ({
      moveCamera: (preset) => sceneRef.current?.moveCamera(preset),
      focusBuilding: (index) => sceneRef.current?.focusBuilding(index),
      focusFloor: (building, floor, team) =>
        sceneRef.current?.focusFloor(building, floor, team),
      zoomBy: (factor) => sceneRef.current?.zoomBy(factor),
      setAutoRotate: (enabled) => sceneRef.current?.setAutoRotate(enabled),
      setSelectedBuilding: (index) =>
        sceneRef.current?.setSelectedBuilding(index),
    }),
    [],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let scene: OfficeScene;
    try {
      scene = createOfficeScene(container, {
        onBuildingSelect: (index) => onSelectRef.current?.(index),
        onPersonSelect: (personId) => onSelectPersonRef.current?.(personId),
        onPersonHover: setHover,
      });
    } catch {
      const message = document.createElement("p");
      message.className =
        "flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground";
      message.textContent = WEBGL_MISSING;
      container.replaceChildren(message);
      return () => container.replaceChildren();
    }
    sceneRef.current = scene;

    const resize = () => {
      scene.resize(
        Math.max(1, container.clientWidth),
        Math.max(1, container.clientHeight),
      );
    };
    resize();

    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    observer?.observe(container);

    return () => {
      observer?.disconnect();
      sceneRef.current = null;
      scene.dispose();
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.setDesks(desks, scope);
  }, [desks, scope]);

  useEffect(() => {
    sceneRef.current?.setLitPeople(litPeople);
  }, [litPeople]);

  useEffect(() => {
    sceneRef.current?.setSelectedBuilding(selectedBuilding);
  }, [selectedBuilding]);

  // Declared after the desks effect, so the markers exist when it runs.
  useEffect(() => {
    sceneRef.current?.setHighlightedPerson(highlightedPersonId);
  }, [highlightedPersonId]);

  return (
    <div className="relative">
      <div ref={containerRef} className={className} />
      {hover && hoveredOccupant && (
        <PersonTooltip occupant={hoveredOccupant} {...hover} />
      )}
    </div>
  );
}
