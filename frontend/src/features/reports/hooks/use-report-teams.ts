import type { TokenClaims } from "@/features/auth/jwt";
import { canPickTeam, useManagedTeams } from "@/features/manager/hooks";

export type ReportTeam = { id: string; name: string };

/**
 * Teams the user may report on: all for admins, managed ones for managers.
 *
 * The same query as the manager space, under the same key, so the team list
 * is fetched once per session instead of once per page that needs it.
 * Null while the list loads, so a page does not mistake it for "no team".
 */
export function useReportTeams(user: TokenClaims | null): ReportTeam[] | null {
  const { data, isPending } = useManagedTeams(user);
  if (!canPickTeam(user?.role)) return [];
  if (isPending) return null;
  return (data ?? []).map(({ id, name }) => ({ id, name }));
}
