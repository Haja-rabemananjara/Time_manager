import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { getContracts } from "@/features/reports/api";

import * as api from "./api";

const TEAMS = ["teams"] as const;

export const useTeams = () =>
  useQuery({ queryKey: TEAMS, queryFn: api.getTeams });
export const useTeam = (id?: string) =>
  useQuery({
    queryKey: [...TEAMS, id],
    queryFn: () => api.getTeam(id!),
    enabled: !!id,
  });

export const useMembers = (teamId?: string) =>
  useQuery({
    queryKey: [...TEAMS, teamId, "members"],
    queryFn: () => api.getMembers(teamId!),
    enabled: !!teamId,
  });

/** Weekly contract hours of every account, from its open contract. */
export const useWeeklyHours = () =>
  useQuery({
    queryKey: ["contracts", "weekly-hours"],
    queryFn: async () => {
      const hours = new Map<string, number>();
      for (const contract of await getContracts()) {
        if (contract.end_date === null) {
          hours.set(contract.user.id, Number(contract.weekly_hours));
        }
      }
      return hours;
    },
  });

export const useUsers = () =>
  useQuery({ queryKey: ["users", "all"], queryFn: api.getUsers });

/** Runs a change, then reloads every teams query (lists and members). */
function useTeamMutation<TArgs, TResult>(
  fn: (args: TArgs) => Promise<TResult>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: TEAMS }),
  });
}

export const useCreateTeam = () => useTeamMutation(api.createTeam);
export const useUpdateTeam = () => useTeamMutation(api.updateTeam);
export const useDeleteTeam = () => useTeamMutation(api.deleteTeam);
export const useAddMember = () => useTeamMutation(api.addMember);
export const useRemoveMember = () => useTeamMutation(api.removeMember);
