import { useSyncExternalStore } from "react";

import { apiFetch } from "@/lib/api-client";

export type PresenceStatus =
  "office" | "remote" | "absent" | "forgotten" | "missing" | "idle";

/** GET /v1/presence: one row per person the viewer may see. */
export type Presence = {
  user_id: string;
  status: PresenceStatus;
  /** A short word anyone may read. */
  label: string;
  /** Times and precisions, null when the viewer may not read them. */
  detail: string | null;
};

const REFRESH_MS = 60_000;

let byUser = new Map<string, Presence>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

function publish(next: Map<string, Presence>) {
  byUser = next;
  listeners.forEach((listener) => listener());
}

/** Fetches today's presence; on failure the dots keep their last state. */
export async function refreshPresence() {
  try {
    const response = await apiFetch("/v1/presence");
    if (!response.ok) return;
    const rows = (await response.json()) as Presence[];
    publish(new Map(rows.map((row) => [row.user_id, row])));
  } catch {
    // Offline: the last known dots stay until the next refresh.
  }
}

/** One request now, then one a minute, shared by every dot on screen. */
export function startPresencePolling() {
  if (timer) return;
  void refreshPresence();
  timer = setInterval(() => void refreshPresence(), REFRESH_MS);
}

/** Stops the refresh and forgets the dots, so a new session starts clean. */
export function stopPresencePolling() {
  clearInterval(timer);
  timer = undefined;
  publish(new Map());
}

// Pages under test have no server behind them: only the app polls on its own.
const AUTO_START = import.meta.env.MODE !== "test";

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (AUTO_START) startPresencePolling();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) stopPresencePolling();
  };
}

/** Today's presence of one person, undefined until known or when hidden. */
export function usePresence(userId: string | undefined) {
  return useSyncExternalStore(subscribe, () =>
    userId ? byUser.get(userId) : undefined,
  );
}
