import { failure } from "@/features/corrections/api";
import { fetchAll } from "@/features/planning/api";
import { apiFetch } from "@/lib/api-client";

import type { LeaveDraft, LeaveRequest, LeaveStatus } from "./types";

const URL = "/v1/leave-requests/";

/** mine: my own requests. team: those I decide on. all: every one I may see. */
export const listLeaves = (
  scope: "mine" | "team" | "all",
  status?: LeaveStatus,
) => fetchAll<LeaveRequest>(URL, { scope, ...(status ? { status } : {}) });

export const requestLeave = (draft: LeaveDraft) => send("POST", URL, draft);

export const approveLeave = (id: string) =>
  send("POST", `${URL}${id}/approve/`, {});

export const rejectLeave = (id: string, comment: string) =>
  send("POST", `${URL}${id}/reject/`, { comment });

export const withdrawLeave = (id: string) => send("DELETE", `${URL}${id}/`);

async function send(
  method: "POST" | "DELETE",
  path: string,
  body?: unknown,
): Promise<void> {
  const response = await apiFetch(path, {
    method,
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw await failure(response);
}
