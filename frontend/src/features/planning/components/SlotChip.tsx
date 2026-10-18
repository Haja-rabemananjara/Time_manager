import {
  BuildingIcon,
  CalendarOffIcon,
  GraduationCapIcon,
  HouseIcon,
  PlaneIcon,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";

import { slotLabel, type Viewer } from "../labels";
import { ABSENCE_LABELS, type Absence, type Schedule } from "../types";
import { shortTime } from "../week";

type Look = { icon: LucideIcon; block: string; tint: string };

/**
 * One colour per kind of slot, like the event colours of a calendar app:
 * a tinted fill, a strong bar on the left and a matching icon.
 * The label always says the same thing in words (never colour alone).
 * A sick leave gets the same neutral look as a hidden reason, so the
 * colour never gives away what the label hides.
 */
function look(slot: Schedule): Look {
  switch (slot.type) {
    case "training":
      return {
        icon: GraduationCapIcon,
        block: "bg-chart-4/15 border-l-chart-4",
        tint: "text-chart-4",
      };
    case "leave":
      return {
        icon: PlaneIcon,
        block: "bg-chart-5/12 border-l-chart-5",
        tint: "text-chart-5",
      };
    case "sick":
      return {
        icon: CalendarOffIcon,
        block: "bg-muted border-l-muted-foreground",
        tint: "text-muted-foreground",
      };
    default:
      return slot.work_mode === "remote"
        ? {
            icon: HouseIcon,
            block: "bg-chart-2/12 border-l-chart-2",
            tint: "text-chart-2",
          }
        : {
            icon: BuildingIcon,
            block: "bg-primary/10 border-l-primary",
            tint: "text-primary",
          };
  }
}

/** Blocks fade in when a week is shown; nothing moves for people who ask for less motion. */
const ENTER =
  "animate-in fade-in slide-in-from-bottom-1 duration-300 motion-reduce:animate-none";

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
  const { icon: Icon, block, tint } = look(slot);
  const className = cn(
    "w-full rounded-md border-l-[3px] text-left",
    compact ? "px-2 py-1" : "px-2.5 py-2",
    block,
    ENTER,
    onSelect &&
      "transition-[translate,box-shadow] duration-200 hover:-translate-y-px hover:shadow-soft focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:hover:translate-y-0",
  );
  const content = (
    <>
      {context && <span className="sr-only">{context}, </span>}
      <span
        className={cn(
          "block font-semibold whitespace-nowrap tabular-nums",
          compact ? "text-xs" : "text-[13px]",
        )}
      >
        {time}
      </span>
      <span
        className={cn(
          "flex items-center gap-1 text-foreground/70",
          compact ? "text-[11px] leading-4" : "mt-0.5 text-xs",
        )}
      >
        <Icon
          className={cn("shrink-0", compact ? "size-3" : "size-3.5", tint)}
          aria-hidden
        />
        <span className="truncate">{label}</span>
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
        "rounded-md border-l-[3px] border-l-border-strong bg-muted bg-[repeating-linear-gradient(135deg,transparent_0_6px,hsl(var(--border-strong)_/_0.5)_6px_7px)] text-muted-foreground",
        compact ? "px-2 py-1 text-[11px] leading-4" : "px-2.5 py-2 text-xs",
        ENTER,
      )}
    >
      <span className="block font-semibold text-foreground">
        {ABSENCE_LABELS[absence.type]}
      </span>
      {!compact && <span className="block">Toute la journée</span>}
    </div>
  );
}
