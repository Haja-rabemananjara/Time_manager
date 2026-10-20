import { cn } from "@/lib/utils";

import { KIND_STYLES } from "../kinds";
import { slotKind, slotLabel, type Viewer } from "../labels";
import { ABSENCE_LABELS, type Absence, type Schedule } from "../types";
import { shortTime } from "../week";

/** Blocks fade in when a week is shown; nothing moves for people who ask for less motion. */
const ENTER =
  "animate-in fade-in slide-in-from-bottom-1 duration-300 motion-reduce:animate-none";

type SlotChipProps = {
  slot: Schedule;
  viewer: Viewer;
  /** Shorter version for the team grid. */
  compact?: boolean;
  /** Outlined, when its details are open in the side panel. */
  selected?: boolean;
  /** Makes the chip a button that opens the slot. */
  onSelect?: (slot: Schedule) => void;
  /** Read by screen readers before the time, e.g. the person's name. */
  context?: string;
};

/** A planned slot: a coloured dot and its kind, then the hours on one line. */
export function SlotChip({
  slot,
  viewer,
  compact = false,
  selected = false,
  onSelect,
  context,
}: SlotChipProps) {
  const start = shortTime(slot.planned_start);
  const end = shortTime(slot.planned_end);
  const label = slotLabel(slot, viewer);
  const { tint, dot } = KIND_STYLES[slotKind(slot)];
  const className = cn(
    "w-full rounded-lg text-left",
    compact ? "px-2 py-1.5" : "px-2.5 py-2",
    tint,
    ENTER,
    selected && "ring-2 ring-ink",
    onSelect &&
      "transition-[translate,box-shadow] duration-200 hover:-translate-y-px hover:shadow-soft focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:hover:translate-y-0",
  );
  const content = (
    <>
      {context && <span className="sr-only">{context}, </span>}
      <span
        className={cn(
          "flex items-center gap-1.5 font-semibold",
          compact ? "text-xs" : "text-[13px]",
        )}
      >
        <span
          aria-hidden
          className={cn("size-1.5 shrink-0 rounded-full", dot)}
        />
        <span className="truncate">{label}</span>
      </span>
      <span
        className={cn(
          "mt-0.5 block text-foreground/70 tabular-nums",
          compact ? "text-[11px]" : "text-xs",
        )}
      >
        {start}-<wbr />
        {end}
      </span>
    </>
  );

  if (!onSelect) return <div className={className}>{content}</div>;
  return (
    <button
      type="button"
      className={className}
      onClick={() => onSelect(slot)}
      aria-pressed={selected}
      aria-label={`${context ? `${context}, ` : ""}${label}, de ${start} à ${end}`}
    >
      {content}
    </button>
  );
}

/** A whole day off: light hatching, so it reads as "not working" at a glance. */
export function AbsenceChip({
  absence,
  compact = false,
}: {
  absence: Absence;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-lg bg-muted bg-[repeating-linear-gradient(135deg,transparent_0_6px,hsl(var(--border-strong)_/_0.5)_6px_7px)]",
        compact ? "px-2 py-1.5 text-xs" : "px-2.5 py-2 text-[13px]",
        ENTER,
      )}
    >
      <span className="flex items-center gap-1.5 font-semibold">
        <span
          aria-hidden
          className="size-1.5 shrink-0 rounded-full bg-slot-absence"
        />
        {ABSENCE_LABELS[absence.type]}
      </span>
      <span
        className={cn(
          "mt-0.5 block text-muted-foreground",
          compact ? "text-[11px]" : "text-xs",
        )}
      >
        Journée
      </span>
    </div>
  );
}
