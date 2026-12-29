import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { addDays, today } from "@/lib/day";

import * as api from "./api";

export const requestKeys = {
  remote: (userId: string, from: string) =>
    ["requests", "remote", userId, from] as const,
};

/** Remote requests shown: from a month back, so a recent answer stays visible. */
const REMOTE_BACK = 30;
const REMOTE_AHEAD = 365;

export function useMyRemoteRequests(userId: string) {
  const from = addDays(today(), -REMOTE_BACK);
  return useQuery({
    queryKey: requestKeys.remote(userId, from),
    queryFn: async () =>
      (
        await api.getMySlots(userId, from, addDays(today(), REMOTE_AHEAD))
      ).filter(
        (slot) => slot.work_mode === "remote" && slot.remote_status !== "",
      ),
    enabled: Boolean(userId),
  });
}

/** A remote day changes the requests, the planning and the manager's dashboard. */
function useReloading<T, R>(fn: (input: T) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => queryClient.invalidateQueries(),
  });
}

export const useRequestRemoteDay = () => useReloading(api.requestRemoteDay);
export const useCancelRemoteDay = () => useReloading(api.cancelRemoteDay);
