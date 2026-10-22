import { QueryClient } from "@tanstack/react-query";

/** Shared TanStack Query cache for the whole app. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false },
  },
});
