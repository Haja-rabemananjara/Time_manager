import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as api from "./api";

export const useTeams = () =>
  useQuery({ queryKey: ["teams"], queryFn: api.getTeams });
export const useTeam = (id?: string) =>
  useQuery({
    queryKey: ["teams", id],
    queryFn: () => api.getTeam(id!),
    enabled: !!id,
  });
export const useUsers = () =>
  useQuery({ queryKey: ["users"], queryFn: api.getUsers });

function useTeamMutation<TArgs>(fn: (a: TArgs) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["teams"] }),
  });
}
export const useCreateTeam = () => useTeamMutation(api.createTeam);
export const useUpdateTeam = () => useTeamMutation(api.updateTeam);
export const useDeleteTeam = () => useTeamMutation(api.deleteTeam);
