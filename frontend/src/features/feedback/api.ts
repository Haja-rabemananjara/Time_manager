import { apiFetch } from "@/lib/api-client";

import {
  PAGE_SIZE,
  type Feedback,
  type FeedbackDraft,
  type FeedbackFilters,
  type FeedbackPage,
  type FeedbackStatus,
  type SentFeedback,
} from "./types";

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

/** Admins only: newest first, filtered on the server. */
export async function getFeedback(
  filters: FeedbackFilters,
  page: number,
): Promise<FeedbackPage> {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(PAGE_SIZE),
  });
  if (filters.status) params.set("status", filters.status);
  if (filters.category) params.set("category", filters.category);
  const response = await apiFetch(`${URL}?${params}`);
  if (!response.ok) throw await failure(response);
  return (await response.json()) as FeedbackPage;
}

/** Admins only: mark a remark as new, read or done. */
export async function setFeedbackStatus(
  id: string,
  status: FeedbackStatus,
): Promise<Feedback> {
  const response = await apiFetch(`${URL}${id}/`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
  if (!response.ok) throw await failure(response);
  return (await response.json()) as Feedback;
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
