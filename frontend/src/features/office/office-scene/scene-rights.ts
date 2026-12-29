import type { TokenClaims } from "@/features/auth/jwt";

/**
 * What the signed-in user can see and do in the 3D office. The API decides:
 * it only returns the accounts a role may read, and it checks every decision
 * again. These rules mirror it, so the page never offers what it would refuse.
 */

/** Everyone, the members of one's own teams, or only oneself. */
export type SceneScope = "company" | "team" | "self";

export function scopeOf(user: TokenClaims | null): SceneScope {
  if (user?.role === "admin") return "company";
  return user?.role === "manager" ? "team" : "self";
}

/**
 * Whether the user may answer this person's remote-work request: an admin, or
 * the manager of the person. The API returns a manager only their own members,
 * so being visible means being managed. Nobody answers their own request.
 */
export function canDecideFor(
  user: TokenClaims | null,
  personId: string,
  visibleIds: ReadonlySet<string>,
): boolean {
  if (!user || personId === user.user_id) return false;
  if (user.role === "admin") return true;
  return user.role === "manager" && visibleIds.has(personId);
}

/** A team without anybody on screen is empty only for who sees everyone. */
export const emptyTeamText = (scope: SceneScope) =>
  scope === "company" ? "Équipe vide" : "Hors de votre périmètre";
