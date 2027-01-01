import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { prefetchPageData } from "./page-data";
import { preloadPage, preloadPageCode, preloadWhenIdle } from "./pages";

vi.mock("./page-data", () => ({
  prefetchPageData: vi.fn(() => Promise.resolve()),
}));
const prefetched = vi.mocked(prefetchPageData);

/** Importing a page's code can take a few seconds in the test runner. */
const LONG = { timeout: 15_000 };

describe("page preloading", () => {
  beforeEach(() => prefetched.mockClear());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("loads the code of a known page and ignores any other path", async () => {
    await expect(preloadPageCode("/parametres")).resolves.toBeDefined();
    await expect(preloadPageCode("/inconnue")).resolves.toBeUndefined();
  });

  it("loads the company settings page from its menu path", async () => {
    await expect(
      preloadPageCode("/parametres-entreprise"),
    ).resolves.toHaveProperty("CompanySettingsPage");
  });

  it("loads the data of a page along with its code", async () => {
    preloadPage("/parametres");
    await vi.waitFor(
      () => expect(prefetched).toHaveBeenCalledWith("/parametres"),
      LONG,
    );
  });

  it("waits for the browser to be idle, then skips the page on screen", async () => {
    const idle = vi.fn<(callback: () => void) => number>();
    vi.stubGlobal("requestIdleCallback", idle);
    preloadWhenIdle(["/accueil", "/parametres", "/profil"], "/accueil");
    expect(prefetched).not.toHaveBeenCalled();

    idle.mock.calls[0][0]();
    await vi.waitFor(() => expect(prefetched).toHaveBeenCalledTimes(2), LONG);
    expect(prefetched.mock.calls.map(([path]) => path)).toEqual([
      "/parametres",
      "/profil",
    ]);
  });

  it("falls back on a timer when the browser has no idle callback", async () => {
    vi.stubGlobal("requestIdleCallback", undefined);
    vi.useFakeTimers();
    preloadWhenIdle(["/parametres"], "/accueil");
    vi.advanceTimersByTime(1500);
    vi.useRealTimers();
    await vi.waitFor(
      () => expect(prefetched).toHaveBeenCalledWith("/parametres"),
      LONG,
    );
  });
});
