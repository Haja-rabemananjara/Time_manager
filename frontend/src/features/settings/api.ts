import { apiFetch } from "@/lib/api-client";

import type { Appearance } from "./types";

const URL = "/v1/users/me/preferences/";

export async function getAppearance(): Promise<Appearance> {
  const response = await apiFetch(URL);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as Appearance;
}

export async function updateAppearance(
  changes: Partial<Appearance>,
): Promise<Appearance> {
  const response = await apiFetch(URL, {
    method: "PATCH",
    body: JSON.stringify(changes),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as Appearance;
}
