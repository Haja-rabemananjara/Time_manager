import { useState } from "react";

import type { LoginTokens } from "./use-login";

const API_URL = import.meta.env.VITE_API_URL ?? "/api";

function messageForStatus(status: number): string {
  if (status === 400 || status === 401) {
    return "Code invalide ou expiré.";
  }
  if (status === 429) {
    return "Trop de tentatives. Réessayez dans quelques minutes.";
  }
  return "Une erreur est survenue. Réessayez dans un instant.";
}

/** Second step of the password login: POST /api/v1/auth/mfa/verify. */
export function useMfaVerify() {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function verify(
    mfaToken: string,
    code: string,
  ): Promise<LoginTokens | null> {
    setIsPending(true);
    setError(null);
    try {
      const response = await fetch(`${API_URL}/v1/auth/mfa/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mfa_token: mfaToken, code }),
      });
      if (!response.ok) {
        setError(messageForStatus(response.status));
        return null;
      }
      return (await response.json()) as LoginTokens;
    } catch {
      setError("Impossible de joindre le serveur. Vérifiez votre connexion.");
      return null;
    } finally {
      setIsPending(false);
    }
  }

  return { verify, isPending, error };
}
