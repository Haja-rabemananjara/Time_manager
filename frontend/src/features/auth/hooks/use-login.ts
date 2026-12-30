import { useState } from "react";

import type { LoginValues } from "../schemas";

export type LoginTokens = { access: string; refresh: string };

/** The password was right, a code of the authenticator app is still needed. */
export type MfaChallenge = { mfa_required: true; mfa_token: string };

export type LoginResult = LoginTokens | MfaChallenge;

export const isMfaChallenge = (result: LoginResult): result is MfaChallenge =>
  "mfa_required" in result;

const API_URL = import.meta.env.VITE_API_URL ?? "/api";

function messageForStatus(status: number): string {
  if (status === 400 || status === 401) {
    return "E-mail ou mot de passe incorrect.";
  }
  if (status === 429) {
    return "Trop de tentatives. Réessayez dans quelques minutes.";
  }
  return "Une erreur est survenue. Réessayez dans un instant.";
}

/** Calls POST /api/v1/auth/login (issue #14) and exposes loading and error states. */
export function useLogin() {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function login(values: LoginValues): Promise<LoginResult | null> {
    setIsPending(true);
    setError(null);
    try {
      const response = await fetch(`${API_URL}/v1/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: values.email,
          password: values.password,
        }),
      });
      if (!response.ok) {
        setError(messageForStatus(response.status));
        return null;
      }
      return (await response.json()) as LoginResult;
    } catch {
      setError("Impossible de joindre le serveur. Vérifiez votre connexion.");
      return null;
    } finally {
      setIsPending(false);
    }
  }

  return { login, isPending, error };
}
