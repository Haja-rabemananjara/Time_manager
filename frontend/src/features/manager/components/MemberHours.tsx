import { formatMinutes } from "@/features/dashboard/format";
import { cn } from "@/lib/utils";

import { HOURS_GAP, type MemberRow } from "../insights";

const hours = (value: number) => formatMinutes(Math.round(value * 60));

const gapText = (gap: number) =>
  `${gap < 0 ? "-" : "+"}${formatMinutes(Math.round(Math.abs(gap) * 60))}`;

/** Worked hours per member, with a tick where the contract is reached. */
export function MemberHours({ rows }: { rows: MemberRow[] }) {
  const scale =
    Math.max(1, ...rows.map((row) => Math.max(row.worked, row.due ?? 0))) * 1.1;

  return (
    <ul className="space-y-3">
      {rows.map((row) => {
        const over = row.gap !== null && row.gap > HOURS_GAP;
        return (
          <li
            key={row.id}
            className="grid grid-cols-[minmax(0,8rem)_1fr_auto] items-center gap-3 text-sm sm:grid-cols-[minmax(0,10rem)_1fr_auto_4.5rem]"
          >
            <span className="truncate">{row.name}</span>
            <span aria-hidden className="relative h-2 rounded-full bg-muted">
              <span
                className={cn(
                  "absolute inset-y-0 left-0 rounded-full",
                  over ? "bg-warning" : "bg-primary",
                )}
                style={{ width: `${(row.worked / scale) * 100}%` }}
              />
              {row.due !== null && (
                <span
                  className="absolute -inset-y-1 w-0.5 rounded bg-ink"
                  style={{ left: `${(row.due / scale) * 100}%` }}
                />
              )}
            </span>
            <span className="text-right tabular-nums">{hours(row.worked)}</span>
            <span
              className={cn(
                "hidden text-right text-xs tabular-nums sm:block",
                row.gap === null || Math.abs(row.gap) <= HOURS_GAP
                  ? "text-muted-foreground"
                  : row.gap > 0
                    ? "text-warning"
                    : "text-danger",
              )}
            >
              {row.gap === null ? "sans contrat" : gapText(row.gap)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
