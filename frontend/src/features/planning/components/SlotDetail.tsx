import { Trash2Icon, XIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { formatMinutes } from "@/features/dashboard/format";
import { cn } from "@/lib/utils";

import { KIND_STYLES } from "../kinds";
import { slotKind, slotLabel, type Viewer } from "../labels";
import {
  personName,
  TYPE_LABELS,
  type Absence,
  type Person,
  type Schedule,
} from "../types";
import { absenceOn, shortTime, slotMinutes, slotsOn } from "../week";
import { Avatar } from "./DayView";

type SlotDetailProps = {
  slot: Schedule;
  /** Everyone shown in the grid, to suggest who is free that day. */
  people: Person[];
  slots: Schedule[];
  absences: Absence[];
  viewer: Viewer;
  canEdit: boolean;
  onEdit: (slot: Schedule) => void;
  onDelete: (slot: Schedule) => void;
  onClose: () => void;
  /** What the owner can do with their own slot, such as asking for remote work. */
  actions?: ReactNode;
};

/** Side panel with the details of the selected slot. */
export function SlotDetail({
  slot,
  people,
  slots,
  absences,
  viewer,
  canEdit,
  onEdit,
  onDelete,
  onClose,
  actions,
}: SlotDetailProps) {
  const day = new Date(`${slot.date}T00:00:00`);
  const person =
    people.find((entry) => entry.id === slot.user.id) ??
    ({ ...slot.user, role: "employee" } as Person);
  const label = slotLabel(slot, viewer);
  const { tint, dot } = KIND_STYLES[slotKind(slot)];
  const free = people.filter(
    (entry) =>
      entry.id !== person.id &&
      slotsOn(slots, day, entry.id).length === 0 &&
      !absenceOn(absences, day, entry.id),
  );
  const dateLabel = day.toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <aside
      aria-label="Détail du créneau"
      className="animate-in fade-in slide-in-from-right-2 rounded-xl border border-border bg-card p-5 shadow-soft duration-300 motion-reduce:animate-none"
    >
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-muted-foreground">
          Détail du créneau
        </p>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Fermer le détail"
          className="-mr-2 size-8"
          onClick={onClose}
        >
          <XIcon aria-hidden />
        </Button>
      </div>

      <div className="mt-3 flex items-center gap-3">
        <Avatar person={person} />
        <p className="text-sm font-semibold">{personName(person)}</p>
      </div>

      <div className={cn("mt-4 rounded-xl p-4", tint)}>
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <span aria-hidden className={cn("size-2 rounded-full", dot)} />
          {label}
        </p>
        <p className="mt-1 font-mono text-2xl font-semibold tracking-tight tabular-nums">
          {shortTime(slot.planned_start)}-{shortTime(slot.planned_end)}
        </p>
      </div>

      <dl className="mt-4 grid grid-cols-[6rem_1fr] gap-y-2 text-sm">
        <dt className="text-muted-foreground">Date</dt>
        <dd className="first-letter:uppercase">{dateLabel}</dd>
        <dt className="text-muted-foreground">Type</dt>
        <dd>
          {slot.type === "sick" && label === "Absence"
            ? "Absence"
            : TYPE_LABELS[slot.type]}
        </dd>
        <dt className="text-muted-foreground">Durée</dt>
        <dd className="tabular-nums">
          {formatMinutes(slotMinutes(slot.planned_start, slot.planned_end))}
        </dd>
      </dl>

      {free.length > 0 && (
        <div className="mt-5">
          <p className="text-xs font-medium text-muted-foreground">
            Disponibles ce jour-là
          </p>
          <ul className="mt-2 space-y-2">
            {free.slice(0, 4).map((entry) => (
              <li key={entry.id} className="flex items-center gap-2 text-sm">
                <Avatar person={entry} />
                <span className="flex-1 truncate">{personName(entry)}</span>
                <span className="rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-medium text-success">
                  Libre
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {actions && <div className="mt-6 space-y-2">{actions}</div>}

      {canEdit && (
        <div className="mt-6 space-y-2">
          <Button
            className="w-full bg-ink text-background hover:bg-ink/90"
            onClick={() => onEdit(slot)}
          >
            Modifier
          </Button>
          <Button
            variant="ghost"
            className="w-full text-danger hover:bg-danger-soft hover:text-danger"
            onClick={() => onDelete(slot)}
          >
            <Trash2Icon aria-hidden />
            Supprimer le créneau
          </Button>
        </div>
      )}
    </aside>
  );
}
