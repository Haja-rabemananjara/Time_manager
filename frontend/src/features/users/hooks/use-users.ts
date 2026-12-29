import { useCallback, useEffect, useState } from "react";

import type { Role } from "@/features/auth/jwt";
import { apiFetch } from "@/lib/api-client";

import type { User, UserListPage } from "../types";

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

async function getPage(query: URLSearchParams): Promise<UserListPage> {
  const response = await apiFetch(`/v1/users/?${query}`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as UserListPage;
}

/** One account as a page of one line, or an empty page when it is not found. */
async function getOnly(id: string): Promise<UserListPage> {
  const response = await apiFetch(`/v1/users/${encodeURIComponent(id)}/`);
  if (!response.ok && response.status !== 404) {
    throw new Error(`HTTP ${response.status}`);
  }
  const results = response.ok ? [(await response.json()) as User] : [];
  return { count: results.length, next: null, previous: null, results };
}

/** The users list, or the single account `only` when an id is given. */
export function useUsers(
  page: number,
  ordering = "last_name",
  search = "",
  role: Role | "all" = "all",
  only: string | null = null,
) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [version, setVersion] = useState(0);
  const settled = useDebounced(search.trim());

  useEffect(() => {
    let cancelled = false;
    const query = new URLSearchParams({ page: String(page), ordering });
    if (settled) query.set("search", settled);
    if (role !== "all") query.set("role", role);
    (only ? getOnly(only) : getPage(query))
      .then((data) => {
        if (!cancelled) setState({ status: "ready", page: data });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [page, ordering, settled, role, only, version]);

  /** Reads the list again; the current one stays on screen meanwhile. */
  const reload = useCallback(() => {
    setState((current) =>
      current.status === "ready" ? current : { status: "loading" },
    );
    setVersion((value) => value + 1);
  }, []);
  return { state, reload };
}
