import { describe, expect, it } from "vitest";

import { badgeText, routeFor, timeAgo } from "./format";

const NOW = new Date("2026-10-24T12:00:00Z");

describe("timeAgo", () => {
  it("says 'À l'instant' under a minute", () => {
    expect(timeAgo("2026-10-24T11:59:30Z", NOW)).toBe("À l'instant");
  });

  it("uses minutes, hours then days", () => {
    expect(timeAgo("2026-10-24T11:55:00Z", NOW)).toBe("Il y a 5 min");
    expect(timeAgo("2026-10-24T09:00:00Z", NOW)).toBe("Il y a 3 h");
    expect(timeAgo("2026-10-21T12:00:00Z", NOW)).toBe("Il y a 3 j");
  });

  it("never goes negative when the clock is slightly off", () => {
    expect(timeAgo("2026-10-24T12:00:30Z", NOW)).toBe("À l'instant");
  });
});

describe("badgeText", () => {
  it("shows the number, capped at 99+", () => {
    expect(badgeText(3)).toBe("3");
    expect(badgeText(99)).toBe("99");
    expect(badgeText(100)).toBe("99+");
  });
});

describe("routeFor", () => {
  it("opens the page the notification is about", () => {
    expect(routeFor("feedback_received")).toBe("/feedback");
    expect(routeFor("remote_requested")).toBe("/manager");
    expect(routeFor("leave_requested")).toBe("/manager");
    expect(routeFor("leave_decided")).toBe("/planning");
    expect(routeFor("long_shift_warning")).toBe("/pointages");
    expect(routeFor("incomplete_clock")).toBe("/pointages");
    expect(routeFor("clock_needs_review")).toBe("/manager");
    expect(routeFor("correction_submitted")).toBe("/manager");
    expect(routeFor("corrections_reminder")).toBe("/manager");
    expect(routeFor("correction_decided")).toBe("/pointages");
  });

  it("sends a clocking without team or contract to the right page", () => {
    expect(routeFor("missing_setup")).toBe("/profil");
    expect(routeFor("setup_needs_review")).toBe("/utilisateurs");
  });

  it("has no page for a type it does not know", () => {
    expect(routeFor("brand_new")).toBeNull();
  });
});
