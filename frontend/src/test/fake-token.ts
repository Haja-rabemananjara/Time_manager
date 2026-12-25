import type { Role } from "@/features/auth/jwt";

/** Builds an unsigned JWT with the claims the backend puts in the access token. */
export function fakeToken(
  role: Role,
  email = "lauren@primebank.fr",
  claims: Record<string, unknown> = {},
) {
  const encode = (value: object) =>
    btoa(
      String.fromCodePoint(...new TextEncoder().encode(JSON.stringify(value))),
    )
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replaceAll("=", "");
  const exp = Math.floor(Date.now() / 1000) + 300;
  return `${encode({ alg: "HS256" })}.${encode({ email, role, exp, ...claims })}.signature`;
}
