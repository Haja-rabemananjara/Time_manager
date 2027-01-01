/** Where to go after signing in: the page that asked for it, or the home page. */
export function returnPath(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from;
  const inside =
    typeof from === "string" &&
    from.startsWith("/") &&
    !from.startsWith("//") &&
    !from.startsWith("/connexion");
  return inside ? from : "/accueil";
}
