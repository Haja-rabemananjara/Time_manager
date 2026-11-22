import { BellIcon } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

import { badgeText, routeFor, timeAgo } from "./format";
import {
  useMarkAllRead,
  useMarkRead,
  useNotifications,
  useUnreadCount,
} from "./hooks";

/** Bell of the top bar: unread badge, latest notifications, mark all as read. */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const list = useNotifications();
  const unread = useUnreadCount();
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();

  const count = unread.data ?? 0;
  const label =
    count > 0
      ? `Notifications, ${count} non lue${count > 1 ? "s" : ""}`
      : "Notifications";

  const onMarkAll = () =>
    markAll.mutate(undefined, {
      onError: () =>
        toast.error(
          "Impossible de marquer les notifications comme lues. Réessayez.",
        ),
    });

  const onMarkOne = (id: string) =>
    markRead.mutate(id, {
      onError: () =>
        toast.error("Impossible de marquer cette notification. Réessayez."),
    });

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          aria-label={label}
          className="relative"
        >
          <BellIcon aria-hidden />
          {count > 0 && (
            <span
              aria-hidden
              className="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-xs font-semibold text-destructive-foreground tabular-nums"
            >
              {badgeText(count)}
            </span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent align="end" className="w-80 gap-0 p-0">
        <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2.5">
          <p className="text-base font-semibold">Notifications</p>
          <Button
            variant="ghost"
            size="sm"
            onClick={onMarkAll}
            disabled={count === 0 || markAll.isPending}
          >
            {markAll.isPending ? "Un instant…" : "Tout marquer comme lu"}
          </Button>
        </div>

        <div className="max-h-96 overflow-y-auto">
          {list.isPending ? (
            <div
              className="space-y-3 p-3"
              role="status"
              aria-label="Chargement"
            >
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : list.isError ? (
            <div className="p-4 text-center">
              <p className="text-sm font-medium">
                Impossible de charger les notifications.
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() => list.refetch()}
              >
                Réessayer
              </Button>
            </div>
          ) : list.data.results.length === 0 ? (
            <div className="p-4 text-center">
              <BellIcon
                className="mx-auto size-5 text-muted-foreground"
                aria-hidden
              />
              <p className="mt-2 text-sm font-medium">Aucune notification</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Vos alertes de pointage et de planning apparaîtront ici.
              </p>
            </div>
          ) : (
            <ul>
              {list.data.results.map((n) => {
                const isUnread = n.read_at === null;
                const route = routeFor(n.type);
                const row = cn(
                  "flex w-full flex-col gap-0.5 px-3 py-2.5 text-left transition-colors",
                  isUnread && "bg-primary-soft",
                );
                const clickable =
                  "hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";
                const content = (
                  <>
                    <span className="flex items-center gap-2 text-sm font-medium">
                      {isUnread && (
                        <span
                          aria-hidden
                          className="size-2 shrink-0 rounded-full bg-primary"
                        />
                      )}
                      {n.title}
                      {isUnread && <span className="sr-only"> (non lue)</span>}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {n.body}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {timeAgo(n.created_at)}
                    </span>
                  </>
                );
                return (
                  <li
                    key={n.id}
                    className="border-b border-border last:border-0"
                  >
                    {route ? (
                      <Link
                        to={route}
                        onClick={() => {
                          if (isUnread) onMarkOne(n.id);
                          setOpen(false);
                        }}
                        className={cn(row, clickable)}
                      >
                        {content}
                      </Link>
                    ) : isUnread ? (
                      <button
                        type="button"
                        onClick={() => onMarkOne(n.id)}
                        className={cn(row, clickable)}
                      >
                        {content}
                      </button>
                    ) : (
                      <div className={row}>{content}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
