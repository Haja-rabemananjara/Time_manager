import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api-client";

/** One signed-in device, as GET /v1/auth/sessions gives it. */
export type DeviceSession = {
  id: string;
  device: string;
  created_at: string;
  last_seen_at: string;
  /** The device showing this page. */
  current: boolean;
};

const URL = "/v1/auth/sessions";

async function ok(response: Response): Promise<Response> {
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response;
}

export const listSessions = async (): Promise<DeviceSession[]> =>
  (await ok(await apiFetch(URL))).json() as Promise<DeviceSession[]>;

export const closeSession = async (id: string): Promise<void> => {
  await ok(await apiFetch(`${URL}/${id}`, { method: "DELETE" }));
};

export const closeOtherSessions = async (): Promise<number> => {
  const body = (await (
    await ok(await apiFetch(`${URL}/others`, { method: "DELETE" }))
  ).json()) as { closed: number };
  return body.closed;
};

export const sessionsKey = ["settings", "sessions"] as const;

export const useSessions = () =>
  useQuery({ queryKey: sessionsKey, queryFn: listSessions });

/** Signs one device out, or every other one when no id is given. */
export function useCloseSessions() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string | null) =>
      id ? closeSession(id).then(() => 1) : closeOtherSessions(),
    onSuccess: () => client.invalidateQueries({ queryKey: sessionsKey }),
  });
}
