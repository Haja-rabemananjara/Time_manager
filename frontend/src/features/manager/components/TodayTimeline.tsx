import { PresenceDot } from "@/components/shared/PresenceDot";
import { cn } from "@/lib/utils";

import {
  DAY_END,
  DAY_START,
  timelinePercent,
  type TimelineRow,
} from "../insights";

const HOURS = Array.from(
  { length: (DAY_END - DAY_START) / 2 + 1 },
  (_, index) => DAY_START + index * 2,
);

const STATUS_TONE: Record<TimelineRow["tone"], string> = {
  office: "text-success",
  remote: "text-info",
  absent: "text-muted-foreground",
  none: "text-muted-foreground",
};

/** Diagonal stripes for absent people, built from theme tokens. */
const HATCH =
  "bg-[repeating-linear-gradient(135deg,var(--color-muted)_0_6px,var(--color-border)_6px_12px)]";

/** Usual office hours covered by the stripes of an absent person. */
const ABSENT_FROM = 9 * 60;
const ABSENT_TO = 18 * 60;

const LEGEND = [
  { label: "Sur site prévu", className: "bg-slot-office" },
  { label: "Télétravail prévu", className: "bg-slot-remote" },
  { label: "Absent", className: HATCH },
];

/** Today's planning per member, with a marker for the current time. */
export function TodayTimeline({
  rows,
  nowMinutes,
}: {
  rows: TimelineRow[];
  nowMinutes: number;
}) {
  const showNow = nowMinutes >= DAY_START * 60 && nowMinutes <= DAY_END * 60;
  const nowLeft = timelinePercent(nowMinutes);
  const nowLabel = `${String(Math.floor(nowMinutes / 60)).padStart(2, "0")}:${String(nowMinutes % 60).padStart(2, "0")}`;

  return (
    <div>
      <ul className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {LEGEND.map((item) => (
          <li key={item.label} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className={cn(
                "size-2.5 rounded-sm border border-border",
                item.className,
              )}
            />
            {item.label}
          </li>
        ))}
      </ul>

      <div className="grid grid-cols-[minmax(0,8.5rem)_1fr] gap-x-3 sm:grid-cols-[minmax(0,11rem)_1fr]">
        <span />
        <div
          aria-hidden
          className="relative mb-2 h-5 text-[11px] text-muted-foreground tabular-nums"
        >
          {HOURS.map((hour, index) => (
            <span
              key={hour}
              className={cn(
                "absolute -translate-x-1/2",
                index % 2 === 1 && "hidden sm:inline",
              )}
              style={{ left: `${timelinePercent(hour * 60)}%` }}
            >
              {String(hour).padStart(2, "0")}h
            </span>
          ))}
          {showNow && (
            <span
              className="absolute -translate-x-1/2 rounded bg-ink px-1 text-background"
              style={{ left: `${nowLeft}%` }}
            >
              {nowLabel}
            </span>
          )}
        </div>

        {rows.map((row) => (
          <div key={row.id} className="contents">
            <div className="flex min-w-0 items-center gap-2 border-t border-border py-2.5">
              <span
                aria-hidden
                className="relative flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground"
              >
                {row.initials}
                <PresenceDot userId={row.id} />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{row.name}</p>
                <p className={cn("truncate text-xs", STATUS_TONE[row.tone])}>
                  {row.status}
                </p>
              </div>
            </div>
            <div aria-hidden className="relative border-t border-border">
              {row.tone === "absent" && (
                <span
                  className={cn(
                    "absolute top-1/2 h-5 -translate-y-1/2 rounded-md border border-border",
                    HATCH,
                  )}
                  style={{
                    left: `${timelinePercent(ABSENT_FROM)}%`,
                    width: `${timelinePercent(ABSENT_TO) - timelinePercent(ABSENT_FROM)}%`,
                  }}
                />
              )}
              {row.slots.map((slot) => (
                <span
                  key={`${slot.start}-${slot.end}`}
                  className={cn(
                    "absolute top-1/2 h-5 -translate-y-1/2 rounded-md border border-border",
                    slot.remote ? "bg-slot-remote" : "bg-slot-office",
                  )}
                  style={{
                    left: `${timelinePercent(slot.start)}%`,
                    width: `${Math.max(1, timelinePercent(slot.end) - timelinePercent(slot.start))}%`,
                  }}
                />
              ))}
              {showNow && (
                <span
                  className="absolute inset-y-0 w-px bg-ink"
                  style={{ left: `${nowLeft}%` }}
                />
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
