import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { clearTokens, getAccessToken, getRefreshToken } from "../token-storage";

const API_URL = import.meta.env.VITE_API_URL ?? "/api";

/** Why the session ended, read by the login page. */
export type LogoutState = { reason: "idle" };

/**
 * Revokes the refresh token on the server (POST /api/v1/auth/logout),
 * then clears the local tokens and goes back to the login page.
 * The local session is cleared even if the server cannot be reached.
 * `expire` does the same after a long inactivity, and the login page says so.
 */
export function useLogout() {
  const navigate = useNavigate();
  const [isPending, setIsPending] = useState(false);

  async function end(state?: LogoutState) {
    setIsPending(true);
    const access = getAccessToken();
    const refresh = getRefreshToken();
    try {
      if (access && refresh) {
        await fetch(`${API_URL}/v1/auth/logout`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${access}`,
          },
          body: JSON.stringify({ refresh }),
        });
      }
    } catch {
      // Server unreachable: the tokens are still removed locally below.
    } finally {
      clearTokens();
      setIsPending(false);
      navigate(
        "/connexion",
        state ? { replace: true, state } : { replace: true },
      );
    }
  }

  return {
    logout: () => end(),
    expire: () => end({ reason: "idle" }),
    isPending,
  };
}
