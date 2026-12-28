import { fetchAll } from "@/features/planning/api";
import { apiFetch } from "@/lib/api-client";

import type { Correction, CorrectionDraft, CorrectionStatus } from "./types";

const URL = "/v1/corrections/";

/** mine: my own requests. team: those I decide on (manager or admin). */
export const listCorrections = (
  scope: "mine" | "team",
  status?: CorrectionStatus,
) => fetchAll<Correction>(URL, { scope, ...(status ? { status } : {}) });

export async function createCorrection(
  draft: CorrectionDraft,
): Promise<Correction> {
  return send(URL, draft);
}

export const approveCorrection = (id: string) =>
  send(`${URL}${id}/approve/`, {});

export const rejectCorrection = (id: string, comment: string) =>
  send(`${URL}${id}/reject/`, { comment });

async function send(path: string, body: unknown): Promise<Correction> {
  const response = await apiFetch(path, {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (!response.ok) throw await failure(response);
  return (await response.json()) as Correction;
}

/** The server's own message: it says why the request was refused. */
export async function failure(response: Response): Promise<Error> {
  try {
    const body = (await response.json()) as { error?: { message?: string } };
    if (body.error?.message) return new Error(body.error.message);
  } catch {
    // Not JSON: fall back to the status.
  }
  return new Error(`HTTP ${response.status}`);
}
