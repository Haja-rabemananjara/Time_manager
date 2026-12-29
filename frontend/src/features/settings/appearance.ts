import { DEFAULT_APPEARANCE, type Appearance, type Theme } from "./types";

/**
 * The last appearance is kept in this browser, so the page is drawn with the
 * right theme before the server answers.
 */
export const STORAGE_KEY = "tm-appearance";

const DARK_QUERY = "(prefers-color-scheme: dark)";

export function readStoredAppearance(): Appearance {
  try {
    const saved = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? "{}",
    ) as Partial<Appearance>;
    return { ...DEFAULT_APPEARANCE, ...saved };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export function storeAppearance(appearance: Appearance) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(appearance));
}

/** "system" follows the device setting. */
export function resolveTheme(theme: Theme): "light" | "dark" {
  if (theme !== "system") return theme;
  return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

/** Puts the appearance on the <html> element, where the CSS reads it. */
export function applyAppearance(appearance: Appearance) {
  const root = document.documentElement;
  const theme = resolveTheme(appearance.theme);
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  root.style.fontSize = `${appearance.font_scale}%`;
  root.dataset.reduceMotion = String(appearance.reduce_motion);
}

/** Calls back when the device switches between light and dark. */
export function onSystemThemeChange(callback: () => void): () => void {
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}
