import { describe, expect, it } from "vitest";

import { avatarColour, KIND_STYLES } from "./kinds";
import { slotKind } from "./labels";
import type { Schedule } from "./types";

const base = { type: "work", work_mode: "office" } as Schedule;

describe("slot kinds", () => {
  it("sorts slots into kinds", () => {
    expect(slotKind(base)).toBe("office");
    expect(slotKind({ ...base, work_mode: "remote" })).toBe("remote");
    expect(slotKind({ ...base, type: "training" })).toBe("training");
    expect(slotKind({ ...base, type: "leave" })).toBe("leave");
    expect(slotKind({ ...base, type: "sick" })).toBe("sick");
  });

  it("uses colour tokens only", () => {
    for (const style of Object.values(KIND_STYLES)) {
      expect(style.tint).toMatch(/slot-/);
      expect(style.tint).not.toMatch(/#|hsl\(/);
    }
  });

  it("gives the same avatar colour to the same person", () => {
    expect(avatarColour("u1")).toBe(avatarColour("u1"));
    expect(avatarColour("u1")).toMatch(/^bg-slot-/);
  });
});
