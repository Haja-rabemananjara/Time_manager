import { useState } from "react";

import type { LoginValues } from "../schemas";

export type LoginTokens = { access: string; refresh: string };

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

  async function login(values: LoginValues): Promise<LoginTokens | null> {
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
      return (await response.json()) as LoginTokens;
    } catch {
      setError("Impossible de joindre le serveur. Vérifiez votre connexion.");
      return null;
    } finally {
      setIsPending(false);
    }
  }

  return { login, isPending, error };
}
