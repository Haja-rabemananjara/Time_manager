import { useCallback, useEffect, useState } from "react";

import type { User } from "@/features/users/types";

import { fetchAll } from "../api";
import type { Person } from "../types";

type Loaded = { status: "error" } | { status: "ready"; people: Person[] };
type State = { status: "idle" } | { status: "loading" } | Loaded;

/**
 * People the viewer can plan, without the viewer: the active members of a
 * manager's teams, or every active account for an admin (GET /api/v1/users/).
 * Nothing is loaded while `enabled` is false.
 */
export function useTeam(enabled: boolean, viewerId?: string) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ key: number; value: Loaded } | null>(
    null,
  );

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    fetchAll<User>("/v1/users/")
      .then((users) => {
        if (cancelled) return;
        const people = users
          .filter((user) => user.is_active && user.id !== viewerId)
          .map(({ id, email, first_name, last_name, role }) => ({
            id,
            email,
            first_name,
            last_name,
            role,
          }));
        setResult({ key: version, value: { status: "ready", people } });
      })
      .catch(() => {
        if (!cancelled) setResult({ key: version, value: { status: "error" } });
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, viewerId, version]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);

  let state: State = { status: "idle" };
  if (enabled) {
    state = result?.key === version ? result.value : { status: "loading" };
  }

  return { state, reload };
}
