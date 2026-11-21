import type { TokenClaims } from "@/features/auth/jwt";
import { canPickTeam, useManagedTeams } from "@/features/manager/hooks";

export type ReportTeam = { id: string; name: string };

/**
 * Teams the user may report on: all for admins, managed ones for managers.
 *
 * The same query as the manager space, under the same key, so the team list
 * is fetched once per session instead of once per page that needs it.
 */
export function useReportTeams(user: TokenClaims | null): ReportTeam[] {
  const { data } = useManagedTeams(user);
  if (!canPickTeam(user?.role)) return [];
  return (data ?? []).map(({ id, name }) => ({ id, name }));
}
