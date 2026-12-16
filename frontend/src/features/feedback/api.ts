import { apiFetch } from "@/lib/api-client";

import type { FeedbackDraft, SentFeedback } from "./types";

const URL = "/v1/feedback/";

export async function sendFeedback(
  draft: FeedbackDraft,
): Promise<SentFeedback> {
  const response = await apiFetch(URL, {
    method: "POST",
    body: JSON.stringify(draft),
  });
  if (!response.ok) throw await failure(response);
  return (await response.json()) as SentFeedback;
}

/** The server's own message, e.g. when the hourly limit is reached. */
async function failure(response: Response): Promise<Error> {
  try {
    const body = (await response.json()) as { error?: { message?: string } };
    if (body.error?.message) return new Error(body.error.message);
  } catch {
    // Not JSON: fall back to the status.
  }
  return new Error(`HTTP ${response.status}`);
}
