import type * as THREE from "three";

import type { PresenceStatus } from "../presence/types";
import { GLYPHS, type MarkName } from "./glyphs";
import { canvasSprite, roundedRect } from "./labels";
import { BADGE_COLORS, STATUS_BADGE_COLORS } from "./palette";
import type { RoleFilter } from "./scene-filters";

/** What the marker over a head tells: status, roles, and a waiting request. */
export type BadgeInfo = {
  /** Undefined while the presence is unknown. */
  status?: PresenceStatus;
  roles: RoleFilter[];
  pending: boolean;
};

/** Size of a badge on screen, in CSS pixels. */
const HEIGHT = 24;
const CHIP = 20;
const ICON = 14;
const GAP = 2;

/** Widest a mark may get, in scene units: from afar, badges shrink instead of overlapping. */
const MAX_MARK_WIDTH = 0.95;

const toCss = (hex: number) => `#${hex.toString(16).padStart(6, "0")}`;

/** Marks of a badge, left to right. Each has its own drawing, not only a colour. */
export function badgeMarks({ status, roles, pending }: BadgeInfo): MarkName[] {
  return [
    status ?? "unknown",
    ...roles,
    ...(pending ? ["pending" as const] : []),
  ];
}

/** Changes with anything the badge shows, so it is redrawn only when needed. */
export const badgeKey = (info: BadgeInfo) => badgeMarks(info).join(" ");

const MAX_FIRST_NAME = 12;

/** "Ada L.": short enough to stand over a desk. The tooltip has the full name. */
export function shortName(name: string): string {
  const [first = "", ...rest] = name.trim().split(/\s+/);
  const shown =
    first.length > MAX_FIRST_NAME
      ? `${first.slice(0, MAX_FIRST_NAME - 1)}…`
      : first;
  const last = rest[rest.length - 1];
  return last ? `${shown} ${last[0].toUpperCase()}.` : shown;
}

function drawGlyph(
  ctx: CanvasRenderingContext2D,
  mark: MarkName,
  centreX: number,
  colour: string,
) {
  ctx.save();
  ctx.translate(centreX - ICON / 2, (HEIGHT - ICON) / 2);
  ctx.scale(ICON / 24, ICON / 24);
  ctx.strokeStyle = colour;
  ctx.lineWidth = 2.6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const path of GLYPHS[mark]) ctx.stroke(new Path2D(path));
  ctx.restore();
}

/**
 * Pill over a head. The status comes first, white on its colour; the roles
 * follow in dark on white; a waiting request closes the pill in amber.
 */
export function createBadge(info: BadgeInfo): THREE.Sprite {
  const marks = badgeMarks(info);
  const width = marks.length * (CHIP + GAP) + GAP;
  const sprite = canvasSprite(width, HEIGHT, (ctx) => {
    ctx.fillStyle = "#ffffff";
    roundedRect(ctx, width, HEIGHT, 7);
    ctx.fill();
    marks.forEach((mark, index) => {
      const x = GAP + index * (CHIP + GAP);
      const chip =
        index === 0
          ? STATUS_BADGE_COLORS[info.status ?? "unknown"]
          : mark === "pending"
            ? BADGE_COLORS.pending
            : null;
      if (chip !== null) {
        ctx.save();
        ctx.translate(x, (HEIGHT - CHIP) / 2);
        ctx.fillStyle = toCss(chip);
        roundedRect(ctx, CHIP, CHIP, 5);
        ctx.fill();
        ctx.restore();
      }
      drawGlyph(
        ctx,
        mark,
        x + CHIP / 2,
        index === 0 ? "#ffffff" : toCss(BADGE_COLORS.ink),
      );
    });
  });
  sprite.userData.screenSize = {
    width,
    height: HEIGHT,
    maxWorldWidth: marks.length * MAX_MARK_WIDTH,
  };
  return sprite;
}
