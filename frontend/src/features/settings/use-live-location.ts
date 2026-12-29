import { useCallback, useEffect, useRef, useState } from "react";

export type Position = {
  latitude: number;
  longitude: number;
  /** Radius in metres within which the device is, as it reports it. */
  accuracy: number;
  /** When the device measured it (ms since epoch). */
  at: number;
};

export type LiveLocation =
  | { status: "idle" }
  | { status: "unsupported" }
  | { status: "searching" }
  | { status: "tracking"; position: Position }
  | { status: "denied" }
  | { status: "unavailable" }
  | { status: "timeout" };

const ERRORS: Record<number, LiveLocation> = {
  1: { status: "denied" },
  2: { status: "unavailable" },
  3: { status: "timeout" },
};

/**
 * Follows the device's own position, for its owner only: it stays in this
 * page's memory and is never sent to the server nor stored.
 */
export function useLiveLocation() {
  const supported =
    typeof navigator !== "undefined" && "geolocation" in navigator;
  const [state, setState] = useState<LiveLocation>(
    supported ? { status: "idle" } : { status: "unsupported" },
  );
  const watch = useRef<number | null>(null);

  const stop = useCallback(() => {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
    setState((current) =>
      current.status === "unsupported" ? current : { status: "idle" },
    );
  }, []);

  const start = useCallback(() => {
    if (!supported || watch.current !== null) return;
    setState({ status: "searching" });
    watch.current = navigator.geolocation.watchPosition(
      ({ coords, timestamp }) =>
        setState({
          status: "tracking",
          position: {
            latitude: coords.latitude,
            longitude: coords.longitude,
            accuracy: coords.accuracy,
            at: timestamp,
          },
        }),
      (error) => {
        if (watch.current !== null) {
          navigator.geolocation.clearWatch(watch.current);
        }
        watch.current = null;
        setState(ERRORS[error.code] ?? { status: "unavailable" });
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 },
    );
  }, [supported]);

  // Leaving the page stops the tracking.
  useEffect(
    () => () => {
      if (watch.current !== null) {
        navigator.geolocation.clearWatch(watch.current);
      }
    },
    [],
  );

  return { state, start, stop };
}

/** OpenStreetMap centred on the position, with a marker on it. */
export function mapLink({ latitude, longitude }: Position): string {
  const lat = latitude.toFixed(6);
  const lon = longitude.toFixed(6);
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`;
}
