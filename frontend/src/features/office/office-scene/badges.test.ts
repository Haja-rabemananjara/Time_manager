import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { badgeKey, badgeMarks, createBadge, shortName } from "./badges";
import { GLYPHS } from "./glyphs";

/** What the fake 2D context was asked to draw, in call order. */
type Recorded = {
  fills: string[];
  strokes: { path: string; style: string }[];
  texts: { text: string; style: string; x: number; y: number }[];
};

/**
 * jsdom has no 2D canvas. This context records the fill colours, the glyph
 * strokes and the texts, so that the badge drawing can be checked.
 */
function recordingContext() {
  const drawn: Recorded = { fills: [], strokes: [], texts: [] };
  const ctx = {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    font: "",
    textBaseline: "",
    lineWidth: 0,
    lineCap: "",
    lineJoin: "",
    save() {},
    restore() {},
    translate() {},
    scale() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    arcTo() {},
    arc() {},
    clip() {},
    fill(): void {
      drawn.fills.push(ctx.fillStyle);
    },
    stroke(path: { d: string }): void {
      drawn.strokes.push({ path: path.d, style: ctx.strokeStyle });
    },
    fillRect() {},
    fillText(text: string, x: number, y: number): void {
      drawn.texts.push({ text, style: ctx.fillStyle, x, y });
    },
    measureText: (text: string) => ({ width: text.length * 7 }),
  };
  return { ctx, drawn };
}

describe("badgeMarks", () => {
  it("starts with the status, then the roles, then the pending request", () => {
    expect(
      badgeMarks({ status: "remote", roles: ["manager", "hr"], pending: true }),
    ).toEqual(["remote", "manager", "hr", "pending"]);
  });

  it("uses a different drawing for each status, not only another colour", () => {
    const marks = (
      [
        "office",
        "remote",
        "leave",
        "unavailable",
        "left",
        "off",
        "absent",
      ] as const
    ).map((status) => badgeMarks({ status, roles: [], pending: false })[0]);
    expect(new Set(marks).size).toBe(7);
  });

  it("marks an unknown status as unknown", () => {
    expect(badgeMarks({ roles: [], pending: false })).toEqual(["unknown"]);
  });

  it("keeps the unknown status first when a request is pending", () => {
    expect(badgeMarks({ roles: ["admin"], pending: true })).toEqual([
      "unknown",
      "admin",
      "pending",
    ]);
  });
});

describe("badgeKey", () => {
  it("changes with anything the badge shows", () => {
    const base = { status: "office" as const, roles: [], pending: false };
    expect(badgeKey(base)).not.toBe(badgeKey({ ...base, pending: true }));
    expect(badgeKey(base)).not.toBe(badgeKey({ ...base, status: "leave" }));
  });

  it("is the marks joined by spaces, so an unknown pending badge reads as such", () => {
    expect(badgeKey({ roles: [], pending: true })).toBe("unknown pending");
  });

  it("is the same for two badges that show the same thing", () => {
    const info = {
      status: "remote" as const,
      roles: ["hr" as const],
      pending: false,
    };
    expect(badgeKey(info)).toBe(badgeKey({ ...info, roles: ["hr"] }));
  });
});

describe("createBadge", () => {
  beforeEach(() => {
    // jsdom has no Path2D: the glyphs are stroked from their SVG path data.
    vi.stubGlobal(
      "Path2D",
      class {
        d: string;
        constructor(d: string) {
          this.d = d;
        }
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function drawWith(info: Parameters<typeof createBadge>[0]) {
    const { ctx, drawn } = recordingContext();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      (() => ctx) as unknown as HTMLCanvasElement["getContext"],
    );
    const sprite = createBadge(info);
    return { sprite, drawn };
  }

  it("sizes the pill to one chip per mark plus the gaps", () => {
    const { sprite } = drawWith({
      status: "office",
      roles: [],
      pending: false,
    });
    // One chip of 20 px and 2 px gaps on each side: 24 px in total.
    expect(sprite.userData.screenSize).toEqual({
      width: 24,
      height: 24,
      maxWorldWidth: 0.95,
    });
  });

  it("grows the pill with each role and with the pending request", () => {
    const { sprite } = drawWith({
      status: "remote",
      roles: ["manager", "hr"],
      pending: true,
    });
    // Four marks: 4 * 22 + 2 = 90 px, and at most 0.95 scene unit each.
    expect(sprite.userData.screenSize).toEqual({
      width: 90,
      height: 24,
      maxWorldWidth: 4 * 0.95,
    });
  });

  it("paints the status chip in its colour and leaves role marks without a chip", () => {
    const { drawn } = drawWith({
      status: "office",
      roles: ["manager"],
      pending: false,
    });
    // White pill, then the emerald status chip. The role gets no chip.
    expect(drawn.fills).toEqual(["#ffffff", "#047857"]);
  });

  it("paints the pending request in amber", () => {
    const { drawn } = drawWith({ roles: [], pending: true });
    expect(drawn.fills).toEqual(["#ffffff", "#475569", "#fbbf24"]);
  });

  it("uses the slate chip for an unknown status", () => {
    const { drawn } = drawWith({ roles: [], pending: false });
    expect(drawn.fills).toEqual(["#ffffff", "#475569"]);
  });

  it("draws the status glyph in white and the role glyphs in ink", () => {
    const { drawn } = drawWith({
      status: "leave",
      roles: ["admin"],
      pending: true,
    });
    const styles = drawn.strokes.map((stroke) => stroke.style);
    const expected = [
      ...Array(GLYPHS.leave.length).fill("#ffffff"),
      ...Array(GLYPHS.admin.length).fill("#0f172a"),
      ...Array(GLYPHS.pending.length).fill("#0f172a"),
    ];
    expect(styles).toEqual(expected);
    expect(drawn.strokes[0].path).toBe(GLYPHS.leave[0]);
  });

  it("returns an invisible sprite that still carries its size without a 2D context", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const sprite = createBadge({
      status: "absent",
      roles: ["hr"],
      pending: false,
    });
    expect(sprite.material.opacity).toBe(0);
    expect(sprite.userData.screenSize.width).toBe(46);
  });
});

describe("shortName", () => {
  it("keeps the first name and the initial of the last name", () => {
    expect(shortName("Ada Lovelace")).toBe("Ada L.");
    expect(shortName("Ada")).toBe("Ada");
  });

  it("cuts a very long first name", () => {
    expect(shortName("Maximiliano-Alexandre Test").length).toBeLessThan(16);
  });
});
