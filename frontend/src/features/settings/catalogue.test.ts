import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { CATALOGUE } from "./types";

const css = readFileSync(resolve(__dirname, "../../index.css"), "utf8");

/** Lightness of the background-color set in a CSS block. */
function baseLightness(selector: string): number {
  const start = css.indexOf(`${selector} {`);
  expect(start, `${selector} is missing`).toBeGreaterThan(-1);
  const body = css.slice(start, css.indexOf("}", start));
  const match = /background-color:\s*hsl\([\d.]+ [\d.]+% ([\d.]+)%\)/.exec(
    body,
  );
  expect(match, `${selector} has no hsl background-color`).not.toBeNull();
  return Number(match![1]);
}

describe("wallpaper catalogue", () => {
  it("starts with Aucun and keeps one entry per design", () => {
    expect(CATALOGUE[0]).toEqual({ value: "none", label: "Aucun" });
    const values = CATALOGUE.map((entry) => entry.value);
    expect(new Set(values).size).toBe(values.length);
  });

  it.each(CATALOGUE.filter((entry) => entry.value !== "none"))(
    "draws $label pale in light and deep in dark",
    ({ value }) => {
      expect(baseLightness(`.wallpaper-${value}`)).toBeGreaterThanOrEqual(88);
      expect(
        baseLightness(`[data-theme="dark"] .wallpaper-${value}`),
      ).toBeLessThanOrEqual(12);
    },
  );
});
