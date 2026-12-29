import { Hourglass } from "lucide-react";
import type { CSSProperties } from "react";

import { ROLE_LABELS } from "@/features/auth/jwt";

import type { Occupant } from "./office-model";
import { STATUS_META } from "./presence/model";

type PersonTooltipProps = {
  occupant: Occupant;
  /** Point above the head, in CSS pixels from the corner of the scene. */
  x: number;
  y: number;
  /** Whether the room is on the left of the person rather than on the right. */
  onRight: boolean;
};

/** Room above the head under which the tooltip stands beside the person instead. */
const MIN_ROOM_ABOVE = 190;
/** From the middle of the person to a tooltip standing beside them. */
const SIDE_GAP = 64;

/**
 * Who is under the pointer: name, role, team, status. It never takes the
 * pointer, so it cannot flicker, and it stays inside the scene.
 */
export function PersonTooltip({ occupant, x, y, onRight }: PersonTooltipProps) {
  const status = occupant.status && STATUS_META[occupant.status];
  const StatusIcon = status?.icon;
  const team = occupant.teams?.length
    ? occupant.teams.join(", ")
    : occupant.pole || "Aucune équipe";
  const position: CSSProperties =
    y >= MIN_ROOM_ABOVE
      ? {
          left: `clamp(7.5rem, ${x}px, calc(100% - 7.5rem))`,
          bottom: `calc(100% - ${y}px)`,
          transform: "translateX(-50%)",
        }
      : {
          top: Math.max(8, y),
          ...(onRight
            ? { right: `calc(100% - ${x - SIDE_GAP}px)` }
            : { left: x + SIDE_GAP }),
        };

  return (
    <div
      className="pointer-events-none absolute z-10 w-56 rounded-lg border bg-popover p-3 text-sm text-popover-foreground shadow-md"
      style={position}
    >
      <p className="font-semibold">{occupant.name}</p>
      {occupant.role && (
        <p className="text-muted-foreground">{ROLE_LABELS[occupant.role]}</p>
      )}
      <p className="text-muted-foreground">{team}</p>
      <p className="mt-1.5 flex items-center gap-1.5 font-medium">
        {StatusIcon && <StatusIcon aria-hidden="true" className="size-4" />}
        {status?.label ?? "Statut inconnu"}
      </p>
      {occupant.pending && (
        <p className="mt-1 flex items-center gap-1.5 font-medium">
          <Hourglass aria-hidden="true" className="size-4 shrink-0" />
          Demande de télétravail en attente
        </p>
      )}
    </div>
  );
}
