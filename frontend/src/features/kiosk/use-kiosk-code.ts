import { useEffect, useState } from "react";

import { fetchKioskCode, KioskRevoked, type KioskCode } from "./api";

export const RETRY_MS = 5000;
const MARGIN_MS = 300;

export type KioskState =
  | { status: "loading" }
  | { status: "ready"; data: KioskCode; until: number }
  | { status: "offline" }
  | { status: "revoked" };

/** The current code, fetched again as soon as it changes on the server. */
export function useKioskCode(key: string): KioskState {
  const [state, setState] = useState<KioskState>({ status: "loading" });

  useEffect(() => {
    let alive = true;
    let timer: number | undefined;

    const load = async () => {
      try {
        const data = await fetchKioskCode(key);
        if (!alive) return;
        const wait = data.expires_in * 1000;
        setState({ status: "ready", data, until: Date.now() + wait });
        timer = window.setTimeout(load, wait + MARGIN_MS);
      } catch (error) {
        if (!alive) return;
        if (error instanceof KioskRevoked) {
          setState({ status: "revoked" });
          return;
        }
        setState({ status: "offline" });
        timer = window.setTimeout(load, RETRY_MS);
      }
    };

    void load();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [key]);

  return state;
}
