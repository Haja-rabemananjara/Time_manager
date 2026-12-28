import { useCallback, useEffect, useState } from "react";

import type { Role } from "@/features/auth/jwt";
import { apiFetch } from "@/lib/api-client";

import type { UserListPage } from "../types";

type State =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; page: UserListPage };

function useDebounced<T>(value: T, delay = 300) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

export function useUsers(
  page: number,
  ordering = "last_name",
  search = "",
  role: Role | "all" = "all",
) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [version, setVersion] = useState(0);
  const settled = useDebounced(search.trim());

  useEffect(() => {
    let cancelled = false;
    const query = new URLSearchParams({ page: String(page), ordering });
    if (settled) query.set("search", settled);
    if (role !== "all") query.set("role", role);
    apiFetch(`/v1/users/?${query}`)
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = (await response.json()) as UserListPage;
        if (!cancelled) setState({ status: "ready", page: data });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [page, ordering, settled, role, version]);

  /** Reads the list again; the current one stays on screen meanwhile. */
  const reload = useCallback(() => {
    setState((current) =>
      current.status === "ready" ? current : { status: "loading" },
    );
    setVersion((value) => value + 1);
  }, []);
  return { state, reload };
}
