import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useWeather } from "./use-weather";

const location = { city: "Paris", latitude: 48.85, longitude: 2.35 };

function mockWeather(code: number, isDay = 1) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          current: { temperature_2m: 13.6, weather_code: code, is_day: isDay },
        }),
      ),
    ),
  );
}

describe("useWeather", () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    [0, "clear", "Ciel dégagé"],
    [2, "partly", "Éclaircies"],
    [3, "cloudy", "Couvert"],
    [45, "fog", "Brouillard"],
    [53, "drizzle", "Bruine"],
    [63, "rain", "Pluie"],
    [73, "snow", "Neige"],
    [95, "storm", "Orage"],
    [90, "cloudy", "Nuageux"],
  ])("turns weather code %i into %s", async (code, kind, label) => {
    mockWeather(code);
    const { result } = renderHook(() => useWeather(location));
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current).toEqual({
      city: "Paris",
      temperature: 14,
      kind,
      label,
      isDay: true,
    });
  });

  it("reuses the cached weather instead of calling the API", async () => {
    mockWeather(0);
    const first = renderHook(() => useWeather(location));
    await waitFor(() => expect(first.result.current).not.toBeNull());

    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const second = renderHook(() => useWeather(location));
    expect(second.result.current?.kind).toBe("clear");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("stays empty when the weather service fails", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useWeather(location));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(result.current).toBeNull();
  });
});
