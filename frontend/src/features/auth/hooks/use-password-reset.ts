import { useState } from "react";

const API_URL = import.meta.env.VITE_API_URL ?? "/api";

export type ResetResult =
  { ok: true } | { ok: false; invalidLink: boolean; message: string };

const failure = (message: string, invalidLink = false): ResetResult => ({
  ok: false,
  invalidLink,
  message,
});

async function send(path: string, body: object): Promise<ResetResult> {
  try {
    const response = await fetch(`${API_URL}/v1/auth/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (response.ok) return { ok: true };
    if (response.status === 429) {
      return failure(
        "Trop de demandes pour cette adresse. Réessayez plus tard.",
      );
    }
    const { error } = (await response.json().catch(() => ({}))) as {
      error?: { code: string; message: string };
    };
    if (response.status === 400 && error) {
      return failure(error.message, error.code === "invalid_link");
    }
    return failure("Une erreur est survenue. Réessayez dans un instant.");
  } catch {
    return failure(
      "Impossible de joindre le serveur. Vérifiez votre connexion.",
    );
  }
}

/** The two steps of a forgotten password: ask for the link, then use it. */
export function usePasswordReset() {
  const [isPending, setIsPending] = useState(false);

  async function run(path: string, body: object) {
    setIsPending(true);
    const result = await send(path, body);
    setIsPending(false);
    return result;
  }

  return {
    isPending,
    askLink: (email: string) => run("forgot-password", { email }),
    resetPassword: (uid: string, token: string, new_password: string) =>
      run("reset-password", { uid, token, new_password }),
  };
}
