import { afterEach, describe, expect, it, vi } from "vitest";

import {
  STORAGE_KEY,
  applyAppearance,
  onSystemThemeChange,
  readStoredAppearance,
  resolveTheme,
  storeAppearance,
} from "./appearance";
import { DEFAULT_APPEARANCE } from "./types";

function deviceIsDark(dark: boolean) {
  const query = {
    matches: dark,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  vi.spyOn(window, "matchMedia").mockReturnValue(
    query as unknown as MediaQueryList,
  );
  return query;
}

describe("appearance", () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("reads the defaults when nothing or garbage is stored", () => {
    expect(readStoredAppearance()).toEqual(DEFAULT_APPEARANCE);
    localStorage.setItem(STORAGE_KEY, "{oops");
    expect(readStoredAppearance()).toEqual(DEFAULT_APPEARANCE);
  });

  it("keeps what was stored and fills the rest", () => {
    storeAppearance({ ...DEFAULT_APPEARANCE, theme: "dark" });
    expect(readStoredAppearance().theme).toBe("dark");
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ font_scale: 130 }));
    expect(readStoredAppearance()).toEqual({
      ...DEFAULT_APPEARANCE,
      font_scale: 130,
    });
  });

  it("follows the device only for Automatique", () => {
    deviceIsDark(true);
    expect(resolveTheme("system")).toBe("dark");
    expect(resolveTheme("light")).toBe("light");
    deviceIsDark(false);
    expect(resolveTheme("system")).toBe("light");
    expect(resolveTheme("dark")).toBe("dark");
  });

  it("puts the theme, text size and motion on <html>", () => {
    applyAppearance({
      theme: "dark",
      font_scale: 115,
      reduce_motion: true,
      wallpaper: "none",
      has_wallpaper_image: false,
    });
    const root = document.documentElement;
    expect(root.dataset.theme).toBe("dark");
    expect(root.style.colorScheme).toBe("dark");
    expect(root.style.fontSize).toBe("115%");
    expect(root.dataset.reduceMotion).toBe("true");
  });

  it("listens to the device and stops when asked", () => {
    const query = deviceIsDark(false);
    const callback = vi.fn();
    const stop = onSystemThemeChange(callback);
    expect(query.addEventListener).toHaveBeenCalledWith("change", callback);
    stop();
    expect(query.removeEventListener).toHaveBeenCalledWith("change", callback);
  });
});
