import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  fetchNotifications,
  fetchUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
} from "./api";

/** Polling delay: a new notification shows up within a minute. */
export const NOTIFICATIONS_REFETCH_MS = 60_000;

export const notificationKeys = {
  all: ["notifications"] as const,
  list: ["notifications", "list"] as const,
  unreadCount: ["notifications", "unread-count"] as const,
};

export function useNotifications() {
  return useQuery({
    queryKey: notificationKeys.list,
    queryFn: fetchNotifications,
    refetchInterval: NOTIFICATIONS_REFETCH_MS,
  });
}

export function useUnreadCount() {
  return useQuery({
    queryKey: notificationKeys.unreadCount,
    queryFn: fetchUnreadCount,
    refetchInterval: NOTIFICATIONS_REFETCH_MS,
  });
}

/** Refreshes the list and the badge once the server has answered. */
function useRefreshOnSuccess<TArg, TResult>(
  mutationFn: (arg: TArg) => Promise<TResult>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

export const useMarkRead = () => useRefreshOnSuccess(markNotificationRead);

export const useMarkAllRead = () =>
  useRefreshOnSuccess(() => markAllNotificationsRead());