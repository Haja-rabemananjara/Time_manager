import { useQuery } from "@tanstack/react-query";

import type { Range } from "@/features/manager/insights";

import * as api from "./api";

/** `invalidateQueries(["my-clocks"])` reloads every period after a clock in or out. */
export const clockKeys = {
  all: ["my-clocks"] as const,
  history: ({ from, to }: Range) => ["my-clocks", "history", from, to] as const,
  summary: ({ from, to }: Range) => ["my-clocks", "summary", from, to] as const,
};

export const useMyClocks = (range: Range) =>
  useQuery({
    queryKey: clockKeys.history(range),
    queryFn: () => api.getMyClocks(range),
  });

export const useMySummary = (range: Range) =>
  useQuery({
    queryKey: clockKeys.summary(range),
    queryFn: () => api.getMySummary(range),
  });
