import { afterEach, describe, expect, it, vi } from "vitest";

import { prefersReducedMotion } from "./motion";

const systemPrefers = (matches: boolean) =>
  vi
    .spyOn(window, "matchMedia")
    .mockReturnValue({ matches } as unknown as MediaQueryList);

afterEach(() => {
  vi.restoreAllMocks();
  delete document.documentElement.dataset.reduceMotion;
});

describe("prefersReducedMotion", () => {
  it("is off by default", () => {
    systemPrefers(false);
    expect(prefersReducedMotion()).toBe(false);
  });

  it("follows the system preference", () => {
    systemPrefers(true);
    expect(prefersReducedMotion()).toBe(true);
  });

  it("follows the setting of the application, even changed after loading", () => {
    systemPrefers(false);
    document.documentElement.dataset.reduceMotion = "true";
    expect(prefersReducedMotion()).toBe(true);
    document.documentElement.dataset.reduceMotion = "false";
    expect(prefersReducedMotion()).toBe(false);
  });
});
