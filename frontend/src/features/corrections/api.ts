import type { WorkMode } from "@/features/dashboard/hooks/use-clock";
import { fetchAll } from "@/features/planning/api";
import { apiFetch } from "@/lib/api-client";

import type {
  ClosingReport,
  Correction,
  CorrectionDraft,
  CorrectionStatus,
} from "./types";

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

/** The work mode is only needed for a day nobody clocked. */
export const approveCorrection = (id: string, workMode?: WorkMode) =>
  send(`${URL}${id}/approve/`, workMode ? { work_mode: workMode } : {});

export const rejectCorrection = (id: string, comment: string) =>
  send(`${URL}${id}/reject/`, { comment });

/** What is still open up to a day, per manager (admin only). */
export async function getClosing(until: string): Promise<ClosingReport> {
  const response = await apiFetch(`${URL}closing/?until=${until}`);
  if (!response.ok) throw await failure(response);
  return (await response.json()) as ClosingReport;
}

/** `sent` is false when the manager was already reminded today. */
export const remindManager = (manager: string, until: string) =>
  send<{ sent: boolean }>(`${URL}closing/remind/`, { manager, until });

async function send<T = Correction>(path: string, body: unknown): Promise<T> {
  const response = await apiFetch(path, {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (!response.ok) throw await failure(response);
  return (await response.json()) as T;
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
