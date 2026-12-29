import { useEffect, useState } from "react";

import { getMicrosoftIdToken, prepareMicrosoftLogin } from "../microsoft";
import type { LoginTokens } from "./use-login";

const API_URL = import.meta.env.VITE_API_URL ?? "/api";

function messageForStatus(status: number): string {
  if (status === 401) {
    return "Ce compte Microsoft n'est pas autorisé. Contactez votre administrateur.";
  }
  if (status === 503) {
    return "La connexion Microsoft n'est pas disponible pour le moment.";
  }
  return "Une erreur est survenue. Réessayez dans un instant.";
}

/**
 * Signs in through Microsoft: the popup gives an id_token, which
 * POST /api/v1/auth/microsoft exchanges for PrimeBank tokens.
 * The Microsoft client is made ready as soon as the page opens.
 */
export function useMicrosoftLogin() {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(prepareMicrosoftLogin, []);

  async function login(): Promise<LoginTokens | null> {
    setIsPending(true);
    setError(null);
    try {
      const idToken = await getMicrosoftIdToken();
      if (!idToken) return null;
      const response = await fetch(`${API_URL}/v1/auth/microsoft`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id_token: idToken }),
      });
      if (!response.ok) {
        setError(messageForStatus(response.status));
        return null;
      }
      return (await response.json()) as LoginTokens;
    } catch {
      setError("La connexion Microsoft a échoué. Réessayez.");
      return null;
    } finally {
      setIsPending(false);
    }
  }

  return { login, isPending, error };
}
