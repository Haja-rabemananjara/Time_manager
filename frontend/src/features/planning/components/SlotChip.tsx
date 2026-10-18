import {
  BuildingIcon,
  GraduationCapIcon,
  HouseIcon,
  PlaneIcon,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";

import { slotLabel, type Viewer } from "../labels";
import { ABSENCE_LABELS, type Absence, type Schedule } from "../types";
import { shortTime } from "../week";

type Look = { icon: LucideIcon; block: string; icon_: string };

/**
 * A soft tint that fades into white, a thin border of the same hue and an icon.
 * The label always says the same thing in words (never colour alone).
 */
function look(slot: Schedule): Look {
  if (slot.type === "training") {
    return {
      icon: GraduationCapIcon,
      block: "border-warning/25 from-warning-soft",
      icon_: "text-warning",
    };
  }
  if (slot.type !== "work") {
    return {
      icon: PlaneIcon,
      block: "border-border from-muted",
      icon_: "text-muted-foreground",
    };
  }
  return slot.work_mode === "remote"
    ? {
        icon: HouseIcon,
        block: "border-info/25 from-info-soft",
        icon_: "text-info",
      }
    : {
        icon: BuildingIcon,
        block: "border-primary/20 from-primary-soft",
        icon_: "text-primary",
      };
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
  const { icon: Icon, block, icon_ } = look(slot);
  const className = cn(
    "w-full rounded-lg border bg-linear-to-br to-card to-80% text-left",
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
          "flex items-center gap-1 text-muted-foreground",
          compact ? "text-[11px] leading-4" : "mt-0.5 text-xs",
        )}
      >
        <Icon
          className={cn("shrink-0", compact ? "size-3" : "size-3.5", icon_)}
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
        "rounded-lg border border-border bg-muted/60 bg-[repeating-linear-gradient(135deg,transparent_0_6px,hsl(var(--border))_6px_7px)] text-muted-foreground",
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
