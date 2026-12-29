import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import * as api from "./api";
import {
  applyAppearance,
  onSystemThemeChange,
  readStoredAppearance,
  storeAppearance,
} from "./appearance";
import type { Appearance, Preferences } from "./types";

export const appearanceKey = ["settings", "appearance"] as const;
export const wallpaperImageKey = ["settings", "wallpaper-image"] as const;

export const useAppearance = () =>
  useQuery({
    queryKey: appearanceKey,
    queryFn: api.getAppearance,
    staleTime: Infinity,
  });

function show(appearance: Appearance) {
  applyAppearance(appearance);
  storeAppearance(appearance);
}

/**
 * Applies the saved appearance once signed in, and follows the device when
 * the theme is "Automatique".
 */
export function useAppearanceSync() {
  const { data } = useAppearance();

  useEffect(() => {
    if (data) show(data);
  }, [data]);

  useEffect(
    () =>
      onSystemThemeChange(() => {
        const current = readStoredAppearance();
        if (current.theme === "system") applyAppearance(current);
      }),
    [],
  );
}

/** Shows a change at once, then saves it; puts the old look back on failure. */
export function useUpdateAppearance() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.updateAppearance,
    onMutate: (changes) => {
      const before = client.getQueryData<Preferences>(appearanceKey);
      const next = { ...(before ?? readStoredAppearance()), ...changes };
      client.setQueryData(appearanceKey, next);
      show(next);
      return { before };
    },
    onError: (_error, _changes, context) => {
      if (!context?.before) return;
      client.setQueryData(appearanceKey, context.before);
      show(context.before);
    },
    onSuccess: (saved) => client.setQueryData(appearanceKey, saved),
  });
}

/** Imports or deletes the person's own image; the next look comes from the server. */
function useWallpaperChange<T>(request: (input: T) => Promise<Preferences>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: request,
    onSuccess: (saved) => {
      client.setQueryData(appearanceKey, saved);
      show(saved);
      client.removeQueries({ queryKey: wallpaperImageKey });
    },
  });
}

export const useUploadWallpaper = () => useWallpaperChange(api.uploadWallpaper);
export const useDeleteWallpaper = () =>
  useWallpaperChange(() => api.deleteWallpaper());
