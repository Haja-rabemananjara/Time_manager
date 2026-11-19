import { apiFetch } from "@/lib/api-client";

export type PushSubscriptionPayload = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

/** Public VAPID key. Throws when the server has no push configuration (503). */
export async function fetchPublicKey(): Promise<string> {
  const response = await apiFetch("/v1/push/keys");
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return ((await response.json()) as { public_key: string }).public_key;
}

export async function subscribeOnServer(
  payload: PushSubscriptionPayload,
): Promise<void> {
  const response = await apiFetch("/v1/push/subscribe", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
}

export async function unsubscribeOnServer(endpoint: string): Promise<void> {
  const response = await apiFetch("/v1/push/subscribe", {
    method: "DELETE",
    body: JSON.stringify({ endpoint }),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
}
