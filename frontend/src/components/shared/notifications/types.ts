/** One item of `GET /v1/notifications`. Unread when `read_at` is null. */
export type AppNotification = {
  id: string;
  type: string;
  title: string;
  body: string;
  payload: Record<string, unknown>;
  channels: string[];
  read_at: string | null;
  created_at: string;
};

/** Page returned by the DRF `StandardPagination`. */
export type NotificationPage = {
  count: number;
  next: string | null;
  previous: string | null;
  results: AppNotification[];
};