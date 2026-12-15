import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useLiveLocation } from "./use-live-location";

type Success = (position: GeolocationPosition) => void;
type Failure = (error: GeolocationPositionError) => void;

let onPosition: Success;
let onError: Failure;
const geolocation = {
  watchPosition: vi.fn((success: Success, failure: Failure) => {
    onPosition = success;
    onError = failure;
    return 7;
  }),
  clearWatch: vi.fn(),
};

const fix = (latitude: number, longitude: number, accuracy = 12) =>
  ({
    coords: { latitude, longitude, accuracy },
    timestamp: 1_765_000_000_000,
  }) as GeolocationPosition;

describe("useLiveLocation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, "geolocation", {
      value: geolocation,
      configurable: true,
    });
  });
  afterEach(() => {
    cleanup();
    // @ts-expect-error: jsdom has no geolocation; remove the fake one.
    delete navigator.geolocation;
  });

  it("follows the position once started, then stops", () => {
    const { result } = renderHook(() => useLiveLocation());
    expect(result.current.state).toEqual({ status: "idle" });

    act(() => result.current.start());
    expect(result.current.state).toEqual({ status: "searching" });
    expect(geolocation.watchPosition).toHaveBeenCalledWith(
      expect.any(Function),
      expect.any(Function),
      expect.objectContaining({ enableHighAccuracy: true }),
    );

    act(() => onPosition(fix(48.8566, 2.3522)));
    expect(result.current.state).toEqual({
      status: "tracking",
      position: {
        latitude: 48.8566,
        longitude: 2.3522,
        accuracy: 12,
        at: 1_765_000_000_000,
      },
    });

    act(() => result.current.stop());
    expect(geolocation.clearWatch).toHaveBeenCalledWith(7);
    expect(result.current.state).toEqual({ status: "idle" });
  });

  it("does not start a second watch while one runs", () => {
    const { result } = renderHook(() => useLiveLocation());
    act(() => result.current.start());
    act(() => result.current.start());
    expect(geolocation.watchPosition).toHaveBeenCalledTimes(1);
  });

  it.each([
    [1, "denied"],
    [2, "unavailable"],
    [3, "timeout"],
    [9, "unavailable"],
  ])("turns error %i into %s and stops watching", (code, status) => {
    const { result } = renderHook(() => useLiveLocation());
    act(() => result.current.start());
    act(() => onError({ code } as GeolocationPositionError));
    expect(result.current.state).toEqual({ status });
    expect(geolocation.clearWatch).toHaveBeenCalledWith(7);
  });

  it("stops watching when the page is left", () => {
    const { result, unmount } = renderHook(() => useLiveLocation());
    act(() => result.current.start());
    unmount();
    expect(geolocation.clearWatch).toHaveBeenCalledWith(7);
  });

  it("says so when the browser has no geolocation", () => {
    // @ts-expect-error: simulate a browser without the API.
    delete navigator.geolocation;
    const { result } = renderHook(() => useLiveLocation());
    expect(result.current.state).toEqual({ status: "unsupported" });
    act(() => result.current.start());
    act(() => result.current.stop());
    expect(result.current.state).toEqual({ status: "unsupported" });
  });
});
