import { useState } from "react";

import { apiFetch } from "@/lib/api-client";

export type PasswordResult =
  | { ok: true }
  | { ok: false; field?: "old_password" | "new_password"; message: string };

/** POST /api/v1/auth/change-password with the current and the new password. */
export function useChangePassword() {
  const [isPending, setIsPending] = useState(false);

  async function changePassword(
    old_password: string,
    new_password: string,
  ): Promise<PasswordResult> {
    setIsPending(true);
    try {
      const response = await apiFetch("/v1/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ old_password, new_password }),
      });
      if (response.ok) return { ok: true };
      if (response.status === 400) {
        const data = (await response.json().catch(() => ({}))) as Record<
          string,
          string[] | string
        >;
        const first = (value: string[] | string | undefined) =>
          Array.isArray(value) ? value[0] : value;
        if (data.new_password) {
          return {
            ok: false,
            field: "new_password",
            message: first(data.new_password)!,
          };
        }
        // The backend answers in English here: show our own French message.
        return {
          ok: false,
          field: "old_password",
          message: "Mot de passe actuel incorrect.",
        };
      }
      return {
        ok: false,
        message: "Le serveur n'a pas pu enregistrer. Réessayez.",
      };
    } catch {
      return {
        ok: false,
        message: "Impossible de joindre le serveur. Vérifiez votre connexion.",
      };
    } finally {
      setIsPending(false);
    }
  }

  return { changePassword, isPending };
}
