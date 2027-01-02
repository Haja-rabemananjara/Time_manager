import { PlusIcon } from "lucide-react";

import { ROLE_LABELS } from "@/features/auth/jwt";
import { formatMinutes } from "@/features/dashboard/format";
import type { Day } from "@/lib/day";
import { holidayName } from "@/lib/holidays";
import { cn } from "@/lib/utils";

import type { Viewer } from "../labels";
import { personName, type Absence, type Person, type Schedule } from "../types";
import { absenceOn, dayLabels, plannedMinutes, slotsOn } from "../week";
import { Avatar } from "./DayView";
import { AbsenceChip, SlotChip } from "./SlotChip";

type TeamWeekProps = {
  days: Day[];
  today: Day;
  people: Person[];
  slots: Schedule[];
  absences: Absence[];
  viewer: Viewer;
  selectedId?: string;
  onAdd: (person: Person, day: Day) => void;
  onSelect: (slot: Schedule) => void;
};

const ROW =
  "grid grid-cols-[11rem_repeat(7,minmax(0,1fr))] xl:grid-cols-[14rem_repeat(7,minmax(0,1fr))]";

/** Everyone the viewer plans: one row per person, one column per day. */
export function TeamWeek({
  days,
  today,
  people,
  slots,
  absences,
  viewer,
  selectedId,
  onAdd,
  onSelect,
}: TeamWeekProps) {
  return (
    <div role="table" aria-label="Planning de l'équipe">
      <div role="row" className={cn(ROW, "border-b border-border")}>
        <div
          role="columnheader"
          className="flex items-end p-3 text-xs font-medium text-muted-foreground"
        >
          Membre
        </div>
        {days.map((day) => {
          const labels = dayLabels(day);
          const isToday = day === today;
          const holiday = holidayName(day);
          return (
            <div
              key={day}
              role="columnheader"
              aria-label={holiday ? `${labels.long}, férié` : labels.long}
              className="border-l border-border px-3 py-2.5"
            >
              <span
                className={cn(
                  "block text-xs capitalize",
                  isToday
                    ? "font-semibold text-primary"
                    : "text-muted-foreground",
                )}
              >
                {labels.weekday}
              </span>
              <span
                className={cn(
                  "mt-0.5 inline-flex size-7 items-center justify-center rounded-full text-base font-semibold tabular-nums",
                  isToday && "bg-primary text-primary-foreground",
                )}
              >
                {labels.number}
              </span>
              {holiday && (
                <span className="block truncate text-[11px] font-medium text-muted-foreground">
                  Férié · {holiday}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {people.map((person) => (
        <div
          key={person.id}
          role="row"
          className={cn(ROW, "border-b border-border")}
        >
          <div
            role="rowheader"
            className="flex min-w-0 items-center gap-2.5 p-3"
          >
            <Avatar person={person} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">
                {personName(person)}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {ROLE_LABELS[person.role]}
              </p>
            </div>
            <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
              {formatMinutes(
                plannedMinutes(slots.filter((s) => s.user.id === person.id)),
              )}
            </span>
          </div>
          {days.map((day) => {
            const daySlots = slotsOn(slots, day, person.id);
            const absence = absenceOn(absences, day, person.id);
            return (
              <div
                key={day}
                role="cell"
                className={cn(
                  "group flex min-h-18 flex-col gap-1 border-l border-border p-1.5",
                  day === today && "bg-primary/[0.03]",
                )}
              >
                {absence && <AbsenceChip absence={absence} compact />}
                {daySlots.map((slot) => (
                  <SlotChip
                    key={slot.id}
                    slot={slot}
                    viewer={viewer}
                    compact
                    selected={slot.id === selectedId}
                    onSelect={onSelect}
                    context={`${personName(person)}, ${dayLabels(day).long}`}
                  />
                ))}
                <button
                  type="button"
                  onClick={() => onAdd(person, day)}
                  aria-label={`Ajouter un créneau pour ${personName(person)}, ${dayLabels(day).long}`}
                  className={cn(
                    "flex w-full items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    daySlots.length > 0 || absence
                      ? "h-6 opacity-0 group-hover:opacity-100"
                      : "flex-1",
                  )}
                >
                  <PlusIcon className="size-3.5" aria-hidden />
                </button>
              </div>
            );
          })}
        </div>
      ))}

      <div role="row" className={cn(ROW, "bg-surface-alt text-xs")}>
        <div role="rowheader" className="p-3 font-semibold">
          Total
        </div>
        {days.map((day) => {
          const work = slotsOn(slots, day).filter(
            (slot) =>
              slot.type === "work" &&
              people.some((person) => person.id === slot.user.id),
          );
          const count = new Set(work.map((slot) => slot.user.id)).size;
          return (
            <div
              key={day}
              role="cell"
              className="border-l border-border px-3 py-2.5"
            >
              <span className="block font-semibold tabular-nums">
                {formatMinutes(plannedMinutes(work))}
              </span>
              <span className="text-muted-foreground">
                {count} personne{count > 1 ? "s" : ""}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
