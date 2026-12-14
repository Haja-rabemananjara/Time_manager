import type { Day } from "@/lib/day";
import { apiFetch } from "@/lib/api-client";

/** What was read to write an answer. */
export type Source = { label: string; date_from: Day; date_to: Day };

export type Message = {
  role: "user" | "assistant";
  content: string;
  sources?: Source[];
};

export type Answer = { answer: string; sources: Source[] };

/** Limits of the API: an odd count keeps a question first and last. */
const MAX_MESSAGES = 19;
const MAX_LENGTH = 6000;

/** False while the server has no API key. */
export async function getAssistantStatus(): Promise<{ enabled: boolean }> {
  const response = await apiFetch("/v1/assistant/");
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as { enabled: boolean };
}

const FAILURE = "L'assistant ne répond pas. Réessayez dans un instant.";

/** Sends the conversation, which ends with the question, about one team. */
export async function askAssistant(
  team: string,
  messages: Message[],
): Promise<Answer> {
  const response = await apiFetch("/v1/assistant/", {
    method: "POST",
    body: JSON.stringify({
      team,
      messages: messages.slice(-MAX_MESSAGES).map(({ role, content }) => ({
        role,
        content: content.slice(0, MAX_LENGTH),
      })),
    }),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    throw new Error(body?.error?.message ?? FAILURE);
  }
  return (await response.json()) as Answer;
}
