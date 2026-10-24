import { useEffect, useState } from "react";

import type { TokenClaims } from "@/features/auth/jwt";
import { apiFetch } from "@/lib/api-client";

export type ReportTeam = { id: string; name: string };

type ApiTeam = ReportTeam & { manager?: { id: string } | null };

const canPickTeam = (role?: string) => role === "manager" || role === "admin";

/** Teams the user may report on: all for admins, managed ones for managers. */
export function useReportTeams(user: TokenClaims | null): ReportTeam[] {
  const role = user?.role;
  const userId = user?.user_id;
  const [teams, setTeams] = useState<ReportTeam[]>([]);

  useEffect(() => {
    if (!canPickTeam(role)) return;
    let cancelled = false;
    apiFetch("/v1/teams/")
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const body = (await response.json()) as
          ApiTeam[] | { results?: ApiTeam[] };
        const all = Array.isArray(body) ? body : (body.results ?? []);
        const visible =
          role === "admin"
            ? all
            : all.filter((team) => team.manager?.id === userId);
        if (!cancelled) setTeams(visible.map(({ id, name }) => ({ id, name })));
      })
      // Optional filter: on failure the page keeps the user's own KPIs.
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [role, userId]);

  return canPickTeam(role) ? teams : [];
}
