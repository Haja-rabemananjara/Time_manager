import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { managerKeys } from "@/features/manager/hooks";

import * as api from "./api";
import type { LeaveDraft } from "./types";

export const leaveKeys = {
  all: ["leaves"] as const,
  mine: ["leaves", "mine"] as const,
  pending: ["leaves", "team", "pending"] as const,
  waiting: ["leaves", "all", "pending"] as const,
};

export const useMyLeaves = () =>
  useQuery({ queryKey: leaveKeys.mine, queryFn: () => api.listLeaves("mine") });

export const usePendingLeaves = () =>
  useQuery({
    queryKey: leaveKeys.pending,
    queryFn: () => api.listLeaves("team", "pending"),
  });

  /** Every waiting request I may see: mine, my team's, or all for an admin. */
export const useWaitingLeaves = () =>
  useQuery({
    queryKey: leaveKeys.waiting,
    queryFn: () => api.listLeaves("all", "pending"),
  });

export function useRequestLeave() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (draft: LeaveDraft) => api.requestLeave(draft),
    onSuccess: () => client.invalidateQueries({ queryKey: leaveKeys.all }),
  });
}

/** Reloads the list even after a failure: the manager may have just decided. */
export function useWithdrawLeave() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.withdrawLeave(id),
    onSettled: () => client.invalidateQueries({ queryKey: leaveKeys.all }),
  });
}

/** A decision changes the request list and, once approved, the team's absences. */
export function useDecideLeave() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, comment }: { id: string; comment?: string }) =>
      comment === undefined
        ? api.approveLeave(id)
        : api.rejectLeave(id, comment),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: leaveKeys.all }),
        client.invalidateQueries({ queryKey: managerKeys.all }),
      ]),
  });
}
