import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import * as api from "./api";
import type { FeedbackFilters, FeedbackStatus } from "./types";

export const feedbackKeys = {
  all: ["feedback"] as const,
  list: (filters: FeedbackFilters, page: number) =>
    ["feedback", "list", filters, page] as const,
};

/** Keeps the previous page on screen while the next one loads. */
export const useFeedbackList = (filters: FeedbackFilters, page: number) =>
  useQuery({
    queryKey: feedbackKeys.list(filters, page),
    queryFn: () => api.getFeedback(filters, page),
    placeholderData: keepPreviousData,
  });

/** Reloads the lists, since a remark may leave the filtered view. */
export function useSetFeedbackStatus() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: FeedbackStatus }) =>
      api.setFeedbackStatus(id, status),
    onSuccess: () => client.invalidateQueries({ queryKey: feedbackKeys.all }),
  });
}
