import { useCallback, useEffect, useState } from "react";

import type { User } from "@/features/users/types";
import { apiFetch } from "@/lib/api-client";

import type { ProfileValues } from "../schemas";

type State =
  { status: "loading" } | { status: "error" } | { status: "ready"; me: User };

/** The signed-in user (GET/PATCH /api/v1/users/me/). */
export function useMe() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    apiFetch("/v1/users/me/")
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const me = (await response.json()) as User;
        if (!cancelled) setState({ status: "ready", me });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [version]);

  const reload = useCallback(() => {
    setState({ status: "loading" });
    setVersion((value) => value + 1);
  }, []);

  async function updateMe(values: ProfileValues): Promise<User> {
    const response = await apiFetch("/v1/users/me/", {
      method: "PATCH",
      body: JSON.stringify(values),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const me = (await response.json()) as User;
    setState({ status: "ready", me });
    return me;
  }

  return { state, reload, updateMe };
}
