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

/** The imported wallpaper; the server gives it to its owner only. */
export async function getWallpaperImage(): Promise<Blob> {
  const response = await apiFetch("/v1/users/me/wallpaper/");
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.blob();
}

/** The server's own message, so the person reads why a file was refused. */
async function failure(response: Response): Promise<Error> {
  try {
    const body = (await response.json()) as { error?: { message?: string } };
    if (body.error?.message) return new Error(body.error.message);
  } catch {
    // Not JSON: fall back to the status.
  }
  return new Error(`HTTP ${response.status}`);
}

export async function uploadWallpaper(file: File): Promise<Appearance> {
  const body = new FormData();
  body.append("image", file);
  const response = await apiFetch("/v1/users/me/wallpaper/", {
    method: "POST",
    body,
  });
  if (!response.ok) throw await failure(response);
  return (await response.json()) as Appearance;
}

export async function deleteWallpaper(): Promise<Appearance> {
  const response = await apiFetch("/v1/users/me/wallpaper/", {
    method: "DELETE",
  });
  if (!response.ok) throw await failure(response);
  return (await response.json()) as Appearance;
}
