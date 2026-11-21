import { formatMinutes } from "@/features/dashboard/format";
import { cn } from "@/lib/utils";

import type { MemberStats } from "../api";
import { fullName } from "../insights";

const hours = (value: number) => formatMinutes(Math.round(value * 60));

const gapText = (gap: number) =>
  `${gap < 0 ? "-" : "+"}${formatMinutes(Math.round(Math.abs(gap) * 60))}`;

/**
 * Worked hours per member, with a tick where the contract is reached.
 *
 * `flagged` holds the people the server raised an alert about, so the colour
 * and the panel never disagree on who is off track.
 */
export function MemberHours({
  rows,
  flagged,
}: {
  rows: MemberStats[];
  flagged: Set<string>;
}) {
  const scale =
    Math.max(
      1,
      ...rows.map((row) => Math.max(row.total_hours, row.due_hours ?? 0)),
    ) * 1.1;

  return (
    <ul className="space-y-3">
      {rows.map((row) => {
        const gap = row.gap_hours;
        const raised = flagged.has(row.user.id);
        return (
          <li
            key={row.user.id}
            className="grid grid-cols-[minmax(0,8rem)_1fr_auto] items-center gap-3 text-sm sm:grid-cols-[minmax(0,10rem)_1fr_auto_4.5rem]"
          >
            <span className="truncate">{fullName(row.user)}</span>
            <span aria-hidden className="relative h-2 rounded-full bg-muted">
              <span
                className={cn(
                  "absolute inset-y-0 left-0 rounded-full",
                  raised && (gap ?? 0) > 0 ? "bg-warning" : "bg-primary",
                )}
                style={{ width: `${(row.total_hours / scale) * 100}%` }}
              />
              {row.due_hours !== null && (
                <span
                  className="absolute -inset-y-1 w-0.5 rounded bg-ink"
                  style={{ left: `${(row.due_hours / scale) * 100}%` }}
                />
              )}
            </span>
            <span className="text-right tabular-nums">
              {hours(row.total_hours)}
            </span>
            <span
              className={cn(
                "hidden text-right text-xs tabular-nums sm:block",
                gap === null || !raised
                  ? "text-muted-foreground"
                  : gap > 0
                    ? "text-warning"
                    : "text-danger",
              )}
            >
              {gap === null ? "sans contrat" : gapText(gap)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
