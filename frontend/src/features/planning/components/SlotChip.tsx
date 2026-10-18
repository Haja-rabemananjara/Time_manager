import { cn } from "@/lib/utils";

import { slotLabel, type Viewer } from "../labels";
import { ABSENCE_LABELS, type Absence, type Schedule } from "../types";
import { shortTime } from "../week";

/** Colour of the thin bar on the left. The label always says the same thing in words. */
function accent(slot: Schedule): string {
  if (slot.type === "training") return "bg-warning";
  if (slot.type !== "work") return "bg-border-strong";
  return slot.work_mode === "remote" ? "bg-info" : "bg-primary";
}

type SlotChipProps = {
  slot: Schedule;
  viewer: Viewer;
  /** Shorter version for the team grid. */
  compact?: boolean;
  /** Makes the chip a button that opens the slot. */
  onSelect?: (slot: Schedule) => void;
  /** Read by screen readers before the time, e.g. the person's name. */
  context?: string;
};

export function SlotChip({
  slot,
  viewer,
  compact = false,
  onSelect,
  context,
}: SlotChipProps) {
  const start = shortTime(slot.planned_start);
  const end = shortTime(slot.planned_end);
  const time = `${start}-${end}`;
  const label = slotLabel(slot, viewer);
  const className = cn(
    "relative w-full overflow-hidden rounded-md border border-border bg-surface-alt text-left",
    compact ? "py-1 pr-1.5 pl-2.5" : "py-2 pr-2 pl-3.5",
    onSelect &&
      "transition-colors hover:border-border-strong hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
  );
  const content = (
    <>
      <span
        aria-hidden
        className={cn("absolute inset-y-0 left-0 w-1", accent(slot))}
      />
      {context && <span className="sr-only">{context}, </span>}
      <span
        className={cn(
          "block font-medium whitespace-nowrap tabular-nums",
          compact ? "text-xs" : "text-[13px]",
        )}
      >
        {time}
      </span>
      <span
        className={cn(
          "block truncate text-muted-foreground",
          compact ? "text-[11px] leading-4" : "mt-0.5 text-xs",
        )}
      >
        {label}
      </span>
    </>
  );

  if (!onSelect) return <div className={className}>{content}</div>;
  return (
    <button
      type="button"
      className={className}
      onClick={() => onSelect(slot)}
      aria-label={`${context ? `${context}, ` : ""}de ${start} à ${end}, ${label}. Modifier`}
    >
      {content}
    </button>
  );
}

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
        "rounded-md border border-dashed border-border-strong bg-muted text-muted-foreground",
        compact ? "px-2 py-1 text-[11px] leading-4" : "px-3 py-2 text-xs",
      )}
    >
      <span className="block font-medium text-foreground">
        {ABSENCE_LABELS[absence.type]}
      </span>
      {!compact && <span className="block">Toute la journée</span>}
    </div>
  );
}
