/**
 * Geometry of the course of the sun, shared by the login page and the
 * dashboard (SVG units): the sun rises on the left, sets on the right.
 */
export const ARC_WIDTH = 400;
export const ARC_CX = ARC_WIDTH / 2;
export const ARC_HORIZON = 132;
export const ARC_RX = 176;
export const ARC_RY = 100;

/** The point at `t` along the arc: 0 is sunrise, 1 is sunset. */
export function pointAt(t: number) {
  const angle = Math.PI * (1 - t);
  return {
    x: ARC_CX + ARC_RX * Math.cos(angle),
    y: ARC_HORIZON - ARC_RY * Math.sin(angle),
  };
}

/** SVG path of the arc between two positions (0 to 1). */
export function arcPath(from: number, to: number) {
  const start = pointAt(from);
  const end = pointAt(to);
  return `M${start.x} ${start.y} A${ARC_RX} ${ARC_RY} 0 0 1 ${end.x} ${end.y}`;
}
