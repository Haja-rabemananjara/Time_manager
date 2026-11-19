import { apiFetch } from "@/lib/api-client";

import type { AppNotification, NotificationPage } from "./types";

/** The bell shows the latest items only. */
const PAGE_SIZE = 20;

async function ensureOk(response: Response): Promise<void> {
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
}

/** Latest notifications of the signed-in user, newest first (server order). */
export async function fetchNotifications(): Promise<NotificationPage> {
  const query = new URLSearchParams({ page_size: String(PAGE_SIZE) });
  const response = await apiFetch(`/v1/notifications?${query}`);
  await ensureOk(response);
  return (await response.json()) as NotificationPage;
}

/** Number of unread notifications (count of a page_size=1 request). */
export async function fetchUnreadCount(): Promise<number> {
  const query = new URLSearchParams({ unread: "true", page_size: "1" });
  const response = await apiFetch(`/v1/notifications?${query}`);
  await ensureOk(response);
  return ((await response.json()) as NotificationPage).count;
}

export async function markNotificationRead(
  id: string,
): Promise<AppNotification> {
  const response = await apiFetch(`/v1/notifications/${id}/read`, {
    method: "PATCH",
  });
  await ensureOk(response);
  return (await response.json()) as AppNotification;
}

/** Returns how many notifications were updated. */
export async function markAllNotificationsRead(): Promise<number> {
  const response = await apiFetch("/v1/notifications/mark-all-read", {
    method: "POST",
  });
  await ensureOk(response);
  return ((await response.json()) as { updated: number }).updated;
}
