import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import type { User } from "@/features/users/types";
import { apiFetch } from "@/lib/api-client";

import type { ProfileValues } from "../schemas";

type State =
  { status: "loading" } | { status: "error" } | { status: "ready"; me: User };

/** The signed-in user. Shared with the menu, which loads it ahead. */
export const meQuery = () =>
  queryOptions({
    queryKey: ["me"] as const,
    queryFn: async (): Promise<User> => {
      const response = await apiFetch("/v1/users/me/");
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return (await response.json()) as User;
    },
  });

/** The signed-in user (GET/PATCH /api/v1/users/me/). */
export function useMe() {
  const queryClient = useQueryClient();
  const me = useQuery(meQuery());

  let state: State = { status: "loading" };
  if (me.isFetching && me.isError) state = { status: "loading" };
  else if (me.isError) state = { status: "error" };
  else if (me.data) state = { status: "ready", me: me.data };

  const { refetch } = me;
  const reload = useCallback(() => void refetch(), [refetch]);

  async function updateMe(values: ProfileValues): Promise<User> {
    const response = await apiFetch("/v1/users/me/", {
      method: "PATCH",
      body: JSON.stringify(values),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const saved = (await response.json()) as User;
    queryClient.setQueryData(meQuery().queryKey, saved);
    return saved;
  }

  return { state, reload, updateMe };
}
