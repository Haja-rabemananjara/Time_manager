import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  canvasSprite,
  createLabel,
  createTeamSign,
  roundedRect,
} from "./labels";

/** What the fake 2D context was asked to draw, in call order. */
type Recorded = {
  fills: string[];
  texts: { text: string; style: string; font: string; x: number; y: number }[];
  arcs: number[][];
  arcTos: number[][];
  moves: number[][];
  rects: {
    x: number;
    y: number;
    width: number;
    height: number;
    style: string;
  }[];
  scales: number[][];
  closed: number;
};

/**
 * jsdom has no 2D canvas. This context records what is drawn, so that the
 * label and sign drawings can be checked. Text is 7 px per character wide.
 */
function recordingContext() {
  const drawn: Recorded = {
    fills: [],
    texts: [],
    arcs: [],
    arcTos: [],
    moves: [],
    rects: [],
    scales: [],
    closed: 0,
  };
  const ctx = {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    font: "",
    textBaseline: "",
    save() {},
    restore() {},
    translate() {},
    clip() {},
    scale(x: number, y: number): void {
      drawn.scales.push([x, y]);
    },
    beginPath() {},
    closePath(): void {
      drawn.closed += 1;
    },
    moveTo(x: number, y: number): void {
      drawn.moves.push([x, y]);
    },
    arcTo(...args: number[]): void {
      drawn.arcTos.push(args);
    },
    arc(x: number, y: number, radius: number): void {
      drawn.arcs.push([x, y, radius]);
    },
    fill(): void {
      drawn.fills.push(ctx.fillStyle);
    },
    fillRect(x: number, y: number, width: number, height: number): void {
      drawn.rects.push({ x, y, width, height, style: ctx.fillStyle });
    },
    fillText(text: string, x: number, y: number): void {
      drawn.texts.push({ text, style: ctx.fillStyle, font: ctx.font, x, y });
    },
    measureText: (text: string) => ({ width: text.length * 7 }),
  };
  return { ctx, drawn };
}

describe("labels", () => {
  let drawn: Recorded;

  beforeEach(() => {
    const recording = recordingContext();
    drawn = recording.drawn;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      (() => recording.ctx) as unknown as HTMLCanvasElement["getContext"],
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("roundedRect", () => {
    it("traces the four corners of the box, starting from the top edge", () => {
      const { ctx, drawn: path } = recordingContext();
      roundedRect(ctx as unknown as CanvasRenderingContext2D, 100, 30, 8);
      expect(path.moves).toEqual([[8, 0]]);
      expect(path.arcTos).toEqual([
        [100, 0, 100, 30, 8],
        [100, 30, 0, 30, 8],
        [0, 30, 0, 0, 8],
        [0, 0, 100, 0, 8],
      ]);
      expect(path.closed).toBe(1);
    });
  });

  describe("canvasSprite", () => {
    it("sizes the canvas at the pixel ratio and hands the context to the drawer", () => {
      const draw = vi.fn();
      const sprite = canvasSprite(40, 10, draw);
      const texture = sprite.material.map as THREE.CanvasTexture;
      const canvas = texture.image as HTMLCanvasElement;
      expect(canvas.width).toBe(120);
      expect(canvas.height).toBe(30);
      expect(drawn.scales).toEqual([[3, 3]]);
      expect(draw).toHaveBeenCalledTimes(1);
    });

    it("never makes an empty canvas: a zero size becomes one pixel", () => {
      const sprite = canvasSprite(0, 0.2, () => {});
      const canvas = (sprite.material.map as THREE.CanvasTexture)
        .image as HTMLCanvasElement;
      expect(canvas.width).toBe(1);
      expect(canvas.height).toBe(1);
    });

    it("uses a colour texture that keeps its own colours: no fog, no tone mapping", () => {
      const sprite = canvasSprite(10, 10, () => {});
      const texture = sprite.material.map as THREE.CanvasTexture;
      expect(texture.colorSpace).toBe(THREE.SRGBColorSpace);
      expect(sprite.material.transparent).toBe(true);
      expect(sprite.material.depthWrite).toBe(false);
      expect(sprite.material.fog).toBe(false);
      expect(sprite.material.toneMapped).toBe(false);
    });

    it("returns an invisible sprite without drawing when there is no 2D context", () => {
      vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
      const draw = vi.fn();
      const sprite = canvasSprite(10, 10, draw);
      expect(sprite).toBeInstanceOf(THREE.Sprite);
      expect(sprite.material.opacity).toBe(0);
      expect(sprite.material.map).toBeNull();
      expect(sprite.material.depthWrite).toBe(false);
      expect(draw).not.toHaveBeenCalled();
    });
  });

  describe("createLabel", () => {
    it("is a 13 px pill by default, with its size stored for the scale updates", () => {
      const label = createLabel("Ada");
      // 13 px text: pill height is ceil(13 * 1.7) = 23; width is the text
      // (3 chars * 7 px = 21) plus 0.6 em of padding on each side (15.6 px).
      const size = label.userData.screenSize;
      expect(size.height).toBe(23);
      expect(size.width).toBeCloseTo(36.6);
      expect(size.maxWorldWidth).toBeUndefined();
    });

    it("scales the pill height with the text size", () => {
      const label = createLabel("Ada", { size: 20 });
      expect(label.userData.screenSize.height).toBe(34);
      expect(label.userData.screenSize.width).toBeCloseTo(21 + 24);
    });

    it("keeps the widest width it may take in the scene", () => {
      const label = createLabel("Ada", { maxWorldWidth: 2.5 });
      expect(label.userData.screenSize.maxWorldWidth).toBe(2.5);
    });

    it("adds room for a coloured dot before the text", () => {
      const plain = createLabel("Ada");
      const dotted = createLabel("Ada", { dot: 0x10b981 });
      // The dot takes 0.9 em (11.7 px at 13 px) more than the plain pill.
      expect(
        dotted.userData.screenSize.width - plain.userData.screenSize.width,
      ).toBeCloseTo(11.7);
    });

    it("draws the dot in its colour and moves the text after it", () => {
      createLabel("Ada", { dot: 0x10b981 });
      expect(drawn.fills).toContain("#10b981");
      // Dot centre: padding (7.8) + 0.2 em (2.6), radius 0.3 em (3.9).
      expect(drawn.arcs).toHaveLength(1);
      const [[x, y, radius]] = drawn.arcs;
      expect(x).toBeCloseTo(10.4);
      expect(y).toBeCloseTo(11.5);
      expect(radius).toBeCloseTo(3.9);
      expect(drawn.texts[0].text).toBe("Ada");
      expect(drawn.texts[0].x).toBeCloseTo(7.8 + 11.7);
    });

    it("draws the text without a dot right after the padding", () => {
      createLabel("Ada");
      expect(drawn.arcs).toEqual([]);
      expect(drawn.texts[0].text).toBe("Ada");
      expect(drawn.texts[0].x).toBeCloseTo(7.8);
    });

    it("uses a white pill with dark text by default", () => {
      createLabel("Ada");
      expect(drawn.fills[0]).toBe("#ffffff");
      expect(drawn.texts[0].style).toBe("#0f172a");
      expect(drawn.texts[0].font).toBe(
        "600 13px Inter, system-ui, -apple-system, sans-serif",
      );
    });

    it("inverts the colours in dark mode", () => {
      createLabel("Ada", { dark: true });
      expect(drawn.fills[0]).toBe("#0f172a");
      expect(drawn.texts[0].style).toBe("#ffffff");
    });

    it("is drawn over the scene geometry only in dark mode", () => {
      const light = createLabel("Ada");
      const dark = createLabel("Ada", { dark: true });
      expect(light.material.depthTest).toBe(true);
      expect(dark.material.depthTest).toBe(false);
    });

    it("stores the role that decides when the label is shown", () => {
      expect(createLabel("Ada", { role: "name" }).userData.labelRole).toBe(
        "name",
      );
    });

    it("stores no role when none is given, so the label is always shown", () => {
      expect(createLabel("Ada").userData).not.toHaveProperty("labelRole");
    });

    it("keeps the dark rule and the size without a 2D context", () => {
      vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
      const label = createLabel("Ada", { dark: true, role: "overview" });
      expect(label.material.opacity).toBe(0);
      expect(label.material.depthTest).toBe(false);
      expect(label.userData.labelRole).toBe("overview");
      // The text measures 0 px without a context: only the padding is left.
      expect(label.userData.screenSize.width).toBeCloseTo(15.6);
    });
  });

  describe("createTeamSign", () => {
    const base = {
      title: "Recrutement et ressources humaines",
      detail: "3 présents",
      color: 0x3b82f6,
      maxWorldWidth: 4,
    };

    it("is as wide as its longest line plus the 24 px of margins", () => {
      const sign = createTeamSign({ ...base, muted: false });
      // The title (34 chars * 7 = 238 px) is longer than the detail line.
      expect(sign.userData.screenSize).toEqual({
        width: 262,
        height: 38,
        maxWorldWidth: 4,
      });
    });

    it("is a detail label, drawn over the floor and above other labels", () => {
      const sign = createTeamSign({ ...base, muted: false });
      expect(sign.userData.labelRole).toBe("detail");
      expect(sign.material.depthTest).toBe(false);
      expect(sign.renderOrder).toBe(2);
    });

    it("paints a white sign with dark title and a grey detail when not muted", () => {
      createTeamSign({ ...base, muted: false });
      expect(drawn.fills[0]).toBe("#ffffff");
      expect(drawn.texts).toEqual([
        {
          text: base.title,
          style: "#0f172a",
          font: "700 13px Inter, system-ui, -apple-system, sans-serif",
          x: 14,
          y: 12.5,
        },
        {
          text: base.detail,
          style: "#334155",
          font: "500 12px Inter, system-ui, -apple-system, sans-serif",
          x: 14,
          y: 27.5,
        },
      ]);
    });

    it("greys a muted sign: light background and slate text", () => {
      createTeamSign({ ...base, muted: true });
      expect(drawn.fills[0]).toBe("#e2e8f0");
      expect(drawn.texts[0].style).toBe("#334155");
      expect(drawn.texts[1].style).toBe("#334155");
    });

    it("paints the team colour as a 5 px strip on the left edge", () => {
      createTeamSign({ ...base, muted: false });
      expect(drawn.rects).toEqual([
        { x: 0, y: 0, width: 5, height: 38, style: "#3b82f6" },
      ]);
    });
  });
});
