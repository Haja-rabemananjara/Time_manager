import { apiFetch } from "@/lib/api-client";

import type { PresenceResponse } from "./types";

/** Presence of the accounts the caller may see today. Read-only. */
export async function getPresenceToday(): Promise<PresenceResponse> {
  const response = await apiFetch("/v1/presence/today");
  if (!response.ok) {
    throw new Error("La présence du jour est indisponible.");
  }
  return (await response.json()) as PresenceResponse;
}
