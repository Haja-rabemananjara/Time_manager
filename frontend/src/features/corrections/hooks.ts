import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { clockKeys } from "@/features/clocks/hooks";
import type { WorkMode } from "@/features/dashboard/hooks/use-clock";

import * as api from "./api";
import type { CorrectionDraft } from "./types";

export const correctionKeys = {
  all: ["corrections"] as const,
  pending: (scope: "mine" | "team") =>
    ["corrections", scope, "pending"] as const,
  closing: (until: string) => ["corrections", "closing", until] as const,
};

export const pendingCorrectionsQuery = (scope: "mine" | "team") =>
  queryOptions({
    queryKey: correctionKeys.pending(scope),
    queryFn: () => api.listCorrections(scope, "pending"),
  });

export const usePendingCorrections = (scope: "mine" | "team") =>
  useQuery(pendingCorrectionsQuery(scope));

export function useCreateCorrection() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (draft: CorrectionDraft) => api.createCorrection(draft),
    onSuccess: () => client.invalidateQueries({ queryKey: correctionKeys.all }),
  });
}

export const useClosing = (until: string) =>
  useQuery({
    queryKey: correctionKeys.closing(until),
    queryFn: () => api.getClosing(until),
  });

export function useRemindManager(until: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (manager: string) => api.remindManager(manager, until),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: correctionKeys.closing(until) }),
  });
}

/** Approves, or refuses when there is a comment. */
type Decision = { id: string; comment?: string; workMode?: WorkMode };

/** A decision changes the request list and, once approved, the clocks. */
export function useDecideCorrection() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, comment, workMode }: Decision) =>
      comment === undefined
        ? api.approveCorrection(id, workMode)
        : api.rejectCorrection(id, comment),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: correctionKeys.all }),
        client.invalidateQueries({ queryKey: clockKeys.all }),
      ]),
  });
}
