import { describe, expect, it } from "vitest";

import { returnPath } from "./return-path";

describe("returnPath", () => {
  it("brings the person back to the page that asked them to sign in", () => {
    expect(returnPath({ from: "/scan?c=482193" })).toBe("/scan?c=482193");
  });

  it.each([
    null,
    undefined,
    {},
    { from: 42 },
    { reason: "idle" },
    { from: "https://evil.example" },
    { from: "//evil.example" },
    { from: "/connexion" },
  ])("falls back to the home page for %j", (state) => {
    expect(returnPath(state)).toBe("/accueil");
  });
});
