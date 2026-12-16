import { describe, expect, it } from "vitest";

import { formatDetails, formatParis, shortId } from "./format";
import { actionLabel, entityLabel } from "./types";

describe("formatParis", () => {
  it("uses summer time (UTC+2) whatever the browser zone", () => {
    expect(formatParis("2026-10-15T22:30:00Z")).toBe("16/10/2026 00:30:00");
  });

  it("uses winter time (UTC+1)", () => {
    expect(formatParis("2026-12-15T22:30:00Z")).toBe("15/12/2026 23:30:00");
  });
});

describe("formatDetails", () => {
  it("indents the payload", () => {
    expect(formatDetails({ from: "employee" })).toBe(
      '{\n  "from": "employee"\n}',
    );
  });

  it("prints an empty payload as {}", () => {
    expect(formatDetails({})).toBe("{}");
  });
});

describe("shortId", () => {
  it("keeps the first block of a UUID", () => {
    expect(shortId("22222222-aaaa-bbbb-cccc-000000000002")).toBe("22222222");
  });

  it("is empty without an id", () => {
    expect(shortId(null)).toBe("");
  });
});

describe("labels", () => {
  it("translates known actions and entities", () => {
    expect(actionLabel("role_changed")).toBe("Rôle modifié");
    expect(entityLabel("Team")).toBe("Équipe");
    expect(entityLabel("Clock")).toBe("Pointage");
  });

  it("falls back to the raw value", () => {
    expect(actionLabel("brand_new_action")).toBe("brand_new_action");
    expect(entityLabel("Gizmo")).toBe("Gizmo");
  });
});
