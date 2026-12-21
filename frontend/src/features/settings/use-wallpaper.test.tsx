import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";

import { STORAGE_KEY } from "./appearance";
import type { Wallpaper } from "./types";
import { useWallpaper } from "./use-wallpaper";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

function serve(wallpaper: Wallpaper, imageStatus = 200) {
  mockedFetch.mockImplementation(async (path) => {
    if (path === "/v1/users/me/wallpaper/") {
      return new Response("img", {
        status: imageStatus,
        headers: { "Content-Type": "image/webp" },
      });
    }
    return new Response(
      JSON.stringify({
        theme: "light",
        font_scale: 100,
        reduce_motion: false,
        wallpaper,
      }),
    );
  });
}

function renderWallpaper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderHook(() => useWallpaper(), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

const imageCalls = () =>
  mockedFetch.mock.calls.filter(([path]) => path.includes("wallpaper"));

describe("useWallpaper", () => {
  beforeEach(() => {
    mockedFetch.mockReset();
  });
  afterEach(() => localStorage.clear());

  it("uses the stored design until the server answers, then the saved one", async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ wallpaper: "dune" }));
    serve("forest");
    const { result } = renderWallpaper();

    expect(result.current.className).toBe("wallpaper-dune");
    await waitFor(() =>
      expect(result.current.className).toBe("wallpaper-forest"),
    );
    expect(result.current.style).toBeUndefined();
    expect(imageCalls()).toHaveLength(0);
  });

  it("shows the imported image under a veil", async () => {
    serve("custom");
    const { result } = renderWallpaper();

    await waitFor(() => expect(result.current.style).toBeDefined());
    expect(result.current.className).toBe("wallpaper-none");
    expect(result.current.style?.backgroundImage).toContain(
      `data:image/webp;base64,${btoa("img")}")`,
    );
    expect(result.current.style?.backgroundImage).toContain('url("data:');
    expect(result.current.style?.backgroundImage).toContain(
      "hsl(var(--background) / 0.55)",
    );
  });

  it("falls back to the plain page colour when the image cannot load", async () => {
    serve("custom", 404);
    const { result } = renderWallpaper();

    await waitFor(() => expect(imageCalls()).toHaveLength(1));
    expect(result.current).toEqual({ className: "wallpaper-none" });
  });
});
