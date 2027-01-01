import * as THREE from "three";

import type { LabelRole, ScreenSize } from "./label-visibility";

type LabelOptions = {
  /** Text size on screen, in CSS pixels. */
  size?: number;
  /** Optional coloured dot before the text, as a hex number. */
  dot?: number;
  dark?: boolean;
  /** When the label is shown (see label-visibility.ts). Omitted: always. */
  role?: LabelRole;
  /** Widest the label may get in the scene, so that neighbours do not overlap. */
  maxWorldWidth?: number;
};

const FONT_FAMILY = "Inter, system-ui, -apple-system, sans-serif";
/** Drawn larger than shown, for sharp text on high-density screens. */
const PIXEL_RATIO = 3;

/** Rounded rectangle path, used for the label background. */
export function roundedRect(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  radius: number,
) {
  ctx.beginPath();
  ctx.moveTo(radius, 0);
  ctx.arcTo(width, 0, width, height, radius);
  ctx.arcTo(width, height, 0, height, radius);
  ctx.arcTo(0, height, 0, 0, radius);
  ctx.arcTo(0, 0, width, 0, radius);
  ctx.closePath();
}

const toCss = (hex: number) => `#${hex.toString(16).padStart(6, "0")}`;

/** Width of a text in CSS pixels, or 0 without a 2D canvas context. */
function textWidth(font: string, text: string): number {
  const probe = document.createElement("canvas").getContext("2d");
  if (!probe) return 0;
  probe.font = font;
  return Math.ceil(probe.measureText(text).width);
}

/**
 * Sprite that always faces the camera, drawn on a canvas of the given size in
 * CSS pixels. Its texture is released by disposeTree when the scene is.
 * Without a 2D canvas context (jsdom, some headless setups) it returns an
 * invisible sprite, so the scene still builds.
 */
export function canvasSprite(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(width * PIXEL_RATIO));
  canvas.height = Math.max(1, Math.ceil(height * PIXEL_RATIO));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return new THREE.Sprite(
      new THREE.SpriteMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
  }
  ctx.scale(PIXEL_RATIO, PIXEL_RATIO);
  draw(ctx);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      // Texts keep their own colours: no fog, no tone mapping.
      fog: false,
      toneMapped: false,
    }),
  );
}

function sized(
  sprite: THREE.Sprite,
  screenSize: ScreenSize,
  role: LabelRole | undefined,
): THREE.Sprite {
  sprite.userData.screenSize = screenSize;
  if (role) sprite.userData.labelRole = role;
  return sprite;
}

/** Pill-shaped text label, kept at the same size on screen by updateLabelScales. */
export function createLabel(
  text: string,
  { size = 13, dot, dark = false, role, maxWorldWidth }: LabelOptions = {},
): THREE.Sprite {
  const font = `600 ${size}px ${FONT_FAMILY}`;
  const pad = size * 0.6;
  const dotWidth = dot === undefined ? 0 : size * 0.9;
  const width = textWidth(font, text) + pad * 2 + dotWidth;
  const height = Math.ceil(size * 1.7);

  const sprite = canvasSprite(width, height, (ctx) => {
    ctx.fillStyle = dark ? "#0f172a" : "#ffffff";
    roundedRect(ctx, width, height, height / 2);
    ctx.fill();
    if (dot !== undefined) {
      ctx.fillStyle = toCss(dot);
      ctx.beginPath();
      ctx.arc(pad + size * 0.2, height / 2, size * 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.font = font;
    ctx.fillStyle = dark ? "#ffffff" : "#0f172a";
    ctx.textBaseline = "middle";
    ctx.fillText(text, pad + dotWidth, height / 2 + 0.5);
  });
  // Signs of the building and its floors: never cut by a beam or a pillar.
  if (dark) sprite.material.depthTest = false;
  return sized(sprite, { width, height, maxWorldWidth }, role);
}

type SignOptions = {
  title: string;
  /** Second line: the head count, "Équipe vide" and so on. */
  detail: string;
  color: number;
  /** Greyed: nobody to show in this team. */
  muted: boolean;
  maxWorldWidth: number;
};

/** Sign of a team in front of its area: name, head count, and its colour on the left edge. */
export function createTeamSign({
  title,
  detail,
  color,
  muted,
  maxWorldWidth,
}: SignOptions): THREE.Sprite {
  const titleFont = `700 13px ${FONT_FAMILY}`;
  const detailFont = `500 12px ${FONT_FAMILY}`;
  const text = Math.max(
    textWidth(titleFont, title),
    textWidth(detailFont, detail),
  );
  const width = text + 24;
  const height = 38;
  const sprite = canvasSprite(width, height, (ctx) => {
    roundedRect(ctx, width, height, 6);
    ctx.fillStyle = muted ? "#e2e8f0" : "#ffffff";
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = toCss(color);
    ctx.fillRect(0, 0, 5, height);
    ctx.restore();
    ctx.textBaseline = "middle";
    ctx.fillStyle = muted ? "#334155" : "#0f172a";
    ctx.font = titleFont;
    ctx.fillText(title, 14, 12.5);
    ctx.fillStyle = "#334155";
    ctx.font = detailFont;
    ctx.fillText(detail, 14, 27.5);
  });
  // Drawn over the edge of the floor it stands on, which would cut it.
  sprite.material.depthTest = false;
  sprite.renderOrder = 2;
  return sized(sprite, { width, height, maxWorldWidth }, "detail");
}
