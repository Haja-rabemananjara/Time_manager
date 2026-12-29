/**
 * Whether animations must be skipped: asked by the system, or by the
 * appearance setting of the application (features/settings/appearance.ts).
 * Read before each animation, since the setting can change while the scene is open.
 */
export function prefersReducedMotion(): boolean {
  if (document.documentElement.dataset.reduceMotion === "true") return true;
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
