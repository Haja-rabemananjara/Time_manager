import { useCallback, useEffect, useState } from "react";

import { apiFetch } from "@/lib/api-client";

import type { Page, User } from "../types";

type State =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; page: Page<User> };

/** Loads one page of users (GET /api/v1/users/?page=n). */
export function useUsers(page: number) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    apiFetch(`/v1/users/?page=${page}`)
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = (await response.json()) as Page<User>;
        if (!cancelled) setState({ status: "ready", page: data });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [page, version]);

  const reload = useCallback(() => {
    setState({ status: "loading" });
    setVersion((value) => value + 1);
  }, []);

  return { state, reload };
}
