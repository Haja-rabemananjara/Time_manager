import { useQuery } from "@tanstack/react-query";
import type { CSSProperties } from "react";

import { getWallpaperImage } from "./api";
import { readStoredAppearance } from "./appearance";
import { useAppearance, wallpaperImageKey } from "./hooks";

/** The image as a data: URL, usable in CSS with nothing to free afterwards. */
async function loadImage(): Promise<string> {
  const blob = await getWallpaperImage();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** The imported image, fetched only when it is needed. */
export const useWallpaperImage = (enabled: boolean) =>
  useQuery({
    queryKey: wallpaperImageKey,
    queryFn: loadImage,
    enabled,
    staleTime: Infinity,
  });

/**
 * Background of the signed-in pages: a catalogue design, or the imported
 * image under a veil of the page colour so titles stay readable on any photo.
 */
export function useWallpaper(): { className: string; style?: CSSProperties } {
  const { data } = useAppearance();
  const wallpaper = (data ?? readStoredAppearance()).wallpaper;
  const custom = wallpaper === "custom";

  const image = useWallpaperImage(custom);

  const url = image.data;
  if (!custom) return { className: `wallpaper-${wallpaper}` };
  if (!url) return { className: "wallpaper-none" };
  return {
    className: "wallpaper-none",
    style: {
      backgroundImage: `linear-gradient(hsl(var(--background) / 0.55), hsl(var(--background) / 0.55)), url("${url}")`,
      backgroundSize: "cover",
      backgroundPosition: "center",
      backgroundAttachment: "fixed",
    },
  };
}
