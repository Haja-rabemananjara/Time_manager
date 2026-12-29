/**
 * Same rules as the server (backend/apps/users/wallpaper.py), checked first in
 * the browser so a wrong file is refused at once, without uploading it.
 */
export const RULES = {
  types: ["image/jpeg", "image/png", "image/webp"],
  maxBytes: 5 * 1024 * 1024,
  minWidth: 1280,
  minHeight: 720,
} as const;

export const RULES_TEXT = "JPG, PNG ou WebP · 5 Mo max · 1280 × 720 px min.";

/** Returns why the file is refused, or null when it can be sent. */
export async function checkWallpaperFile(file: File): Promise<string | null> {
  if (!(RULES.types as readonly string[]).includes(file.type)) {
    return "Formats acceptés : JPG, PNG ou WebP.";
  }
  if (file.size > RULES.maxBytes) return "L'image dépasse 5 Mo.";
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return "Le fichier n'est pas une image lisible.";
  }
  const { width, height } = bitmap;
  bitmap.close();
  if (width < RULES.minWidth || height < RULES.minHeight) {
    return "L'image doit faire au moins 1280 × 720 pixels.";
  }
  return null;
}
