export type Role = "employee" | "manager" | "admin";

export type TokenClaims = {
  email: string;
  role: Role;
  exp: number;
  /** Id of the user in the database (SimpleJWT default claim). */
  user_id?: string;
};

const ROLES: readonly Role[] = ["employee", "manager", "admin"];

/** Reads the payload of a JWT. No signature check: the backend does that on every call. */
export function decodeToken(token: string): TokenClaims | null {
  const payload = token.split(".")[1];
  if (!payload) return null;
  try {
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const json = new TextDecoder().decode(
      Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)),
    );
    const claims = JSON.parse(json) as Partial<TokenClaims>;
    if (
      typeof claims.email !== "string" ||
      !ROLES.includes(claims.role as Role) ||
      typeof claims.exp !== "number"
    ) {
      return null;
    }
    return claims as TokenClaims;
  } catch {
    return null;
  }
}

export const ROLE_LABELS: Record<Role, string> = {
  employee: "Collaborateur",
  manager: "Manager",
  admin: "Administrateur",
};
