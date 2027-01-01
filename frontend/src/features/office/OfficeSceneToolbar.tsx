import { ZoomIn, ZoomOut } from "lucide-react";

import { OfficeToolButton } from "./OfficeToolButton";
import type { CameraPreset } from "./office-scene/createOfficeScene";

/** The overview has its own button, next to the buildings and the teams. */
const PRESETS: { value: CameraPreset; label: string }[] = [
  { value: "isometric", label: "Isométrique" },
  { value: "top", label: "Dessus" },
  { value: "front", label: "Frontale" },
];

type OfficeSceneToolbarProps = {
  onPreset: (preset: CameraPreset) => void;
  onZoom: (direction: "in" | "out") => void;
  autoRotate: boolean;
  onToggleAutoRotate: () => void;
};

/**
 * Camera controls, laid over the 3D scene. They sit outside the scene's
 * aria-hidden wrapper, so keyboard and screen reader users can reach them.
 */
export function OfficeSceneToolbar({
  onPreset,
  onZoom,
  autoRotate,
  onToggleAutoRotate,
}: OfficeSceneToolbarProps) {
  return (
    <div
      role="group"
      aria-label="Caméra"
      className="flex flex-wrap justify-end gap-1.5"
    >
      {PRESETS.map((preset) => (
        <OfficeToolButton
          key={preset.value}
          onClick={() => onPreset(preset.value)}
        >
          {preset.label}
        </OfficeToolButton>
      ))}
      <OfficeToolButton pressed={autoRotate} onClick={onToggleAutoRotate}>
        Panoramique
      </OfficeToolButton>
      <OfficeToolButton
        iconOnly
        label="Zoom avant"
        onClick={() => onZoom("in")}
      >
        <ZoomIn className="size-4" aria-hidden="true" />
      </OfficeToolButton>
      <OfficeToolButton
        iconOnly
        label="Zoom arrière"
        onClick={() => onZoom("out")}
      >
        <ZoomOut className="size-4" aria-hidden="true" />
      </OfficeToolButton>
    </div>
  );
}
