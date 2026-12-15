import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(__dirname, "../index.css"), "utf8");

type Hsl = [number, number, number];
type Tokens = Record<string, Hsl>;

/** Body of the first CSS block whose selector matches. */
function block(selector: RegExp): string {
  const match = selector.exec(css);
  if (!match) throw new Error(`CSS block not found: ${selector}`);
  const start = css.indexOf("{", match.index);
  let depth = 0;
  for (let i = start; i < css.length; i++) {
    if (css[i] === "{") depth++;
    if (css[i] === "}" && --depth === 0) return css.slice(start + 1, i);
  }
  throw new Error(`Unclosed CSS block: ${selector}`);
}

/** Reads the "--name: H S% L%;" tokens of a block. */
function tokens(body: string): Tokens {
  const out: Tokens = {};
  const re = /--([\w-]+):\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%\s*;/g;
  for (const m of body.matchAll(re)) {
    out[m[1]] = [Number(m[2]), Number(m[3]), Number(m[4])];
  }
  return out;
}

function toRgb([h, s, l]: Hsl): number[] {
  const sat = s / 100;
  const light = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sat * Math.min(light, 1 - light);
  return [0, 8, 4].map(
    (n) => light - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)),
  );
}

function luminance(hsl: Hsl): number {
  const [r, g, b] = toRgb(hsl).map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a: Hsl, b: Hsl) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const light = tokens(block(/:root\s*\{/));
// A token missing from the dark block is inherited from the light one in CSS.
const themes: Record<string, Tokens> = {
  light,
  dark: { ...light, ...tokens(block(/\[data-theme="dark"\]\s*\{/)) },
};

// [text or component, background, minimum ratio] (WCAG AA).
const PAIRS: [string, string, number][] = [
  ["foreground", "background", 4.5],
  ["card-foreground", "card", 4.5],
  ["muted-foreground", "background", 4.5],
  ["muted-foreground", "muted", 4.5],
  ["primary-foreground", "primary", 4.5],
  ["primary-foreground", "primary-hover", 4.5],
  ["primary-foreground", "danger", 4.5], // ConfirmDialog destructive button
  ["danger", "background", 4.5], // error text
  ["ring", "background", 3], // focus ring (UI component)
  ["sidebar-foreground", "sidebar", 4.5], // menu links
  ["sidebar-foreground", "sidebar-hover", 4.5], // hovered menu link
  ["sidebar-foreground-strong", "sidebar", 4.5], // account name
];

describe.each(Object.keys(themes))("color contrast (%s theme)", (name) => {
  it.each(PAIRS)("%s on %s reaches the AA minimum", (fg, bg, min) => {
    const t = themes[name];
    expect(t[fg], `token --${fg} not found`).toBeDefined();
    expect(t[bg], `token --${bg} not found`).toBeDefined();
    expect(ratio(t[fg], t[bg])).toBeGreaterThanOrEqual(min);
  });
});
