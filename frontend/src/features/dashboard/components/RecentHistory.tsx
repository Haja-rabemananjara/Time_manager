import { HistoryIcon, LogInIcon, LogOutIcon } from "lucide-react";

import { formatTime, toDateKey } from "../format";
import type { ClockEvent } from "../types";

function dayLabel(iso: string, now: Date): string {
  const date = new Date(iso);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (toDateKey(date) === toDateKey(now)) return "Aujourd'hui";
  if (toDateKey(date) === toDateKey(yesterday)) return "Hier";
  return date.toLocaleDateString("fr-FR", { weekday: "long" });
}

type RecentHistoryProps = { events: ClockEvent[]; now: Date };

export function RecentHistory({ events, now }: RecentHistoryProps) {
  if (events.length === 0) {
    return (
      <div className="flex flex-col items-center py-8 text-center">
        <span className="flex size-9 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <HistoryIcon className="size-4" aria-hidden />
        </span>
        <p className="mt-3 text-sm text-muted-foreground">
          Vos derniers pointages apparaîtront ici.
        </p>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-border">
      {events.map((event) => {
        const isIn = event.type === "in";
        const Icon = isIn ? LogInIcon : LogOutIcon;
        return (
          <li
            key={`${event.type}-${event.at}`}
            className="flex items-center gap-3 py-3"
          >
            <span className="flex size-8 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <Icon className="size-4" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                {isIn ? "Arrivée" : "Départ"}
              </p>
              <p className="text-xs text-muted-foreground first-letter:uppercase">
                {dayLabel(event.at, now)}
              </p>
            </div>
            <span className="text-sm tabular-nums">{formatTime(event.at)}</span>
          </li>
        );
      })}
    </ul>
  );
}
