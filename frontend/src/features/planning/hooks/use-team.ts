import { useQuery } from "@tanstack/react-query";

import { getMembers } from "@/features/teams/api";

import type { Person } from "../types";

export const teamPeopleKey = (teamId: string) =>
  ["planning", "team-people", teamId] as const;

/**
 * Active members of one team, the viewer left out.
 *
 * One request whatever the size of the company: the planning asks for a
 * team, not for the whole directory.
 */
export function useTeamPeople(teamId: string | undefined, viewerId?: string) {
  return useQuery({
    queryKey: teamPeopleKey(teamId ?? ""),
    queryFn: () => getMembers(teamId as string),
    enabled: Boolean(teamId),
    select: (members): Person[] =>
      members
        .filter(({ user }) => user.is_active && user.id !== viewerId)
        .map(({ user }) => ({
          id: user.id,
          email: user.email,
          first_name: user.first_name,
          last_name: user.last_name,
          role: user.role,
        })),
  });
}
