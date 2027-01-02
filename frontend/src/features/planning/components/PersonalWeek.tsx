import { PlusIcon } from "lucide-react";

import type { Day } from "@/lib/day";
import { holidayName } from "@/lib/holidays";
import { cn } from "@/lib/utils";

import type { Absence, Schedule } from "../types";
import { absenceOn, dayLabels, slotsOn } from "../week";
import type { Viewer } from "../labels";
import { AbsenceChip, SlotChip } from "./SlotChip";

type PersonalWeekProps = {
  days: Day[];
  today: Day;
  slots: Schedule[];
  absences: Absence[];
  viewer: Viewer;
  /** Given only when the viewer may plan this person (an admin for himself). */
  onAdd?: (day: Day) => void;
  onEdit?: (slot: Schedule) => void;
  /** Days that get the add button; every day by default. */
  canAdd?: (day: Day) => boolean;
  /** Text of the add button, "Ajouter" by default. */
  addLabel?: string;
  /** Spoken name of the add button, completed with the day. */
  addAriaLabel?: string;
};

/** One person's week: 7 columns on a wide screen, one row per day on a phone. */
export function PersonalWeek({
  days,
  today,
  slots,
  absences,
  viewer,
  onAdd,
  onEdit,
  canAdd = () => true,
  addLabel = "Ajouter",
  addAriaLabel = "Ajouter un créneau le",
}: PersonalWeekProps) {
  return (
    <ol
      aria-label="Semaine jour par jour"
      className="grid divide-y divide-border md:grid-cols-7 md:divide-x md:divide-y-0"
    >
      {days.map((day) => {
        const labels = dayLabels(day);
        const isToday = day === today;
        const daySlots = slotsOn(slots, day);
        const absence = absenceOn(absences, day);
        const holiday = holidayName(day);
        const isEmpty = daySlots.length === 0 && !absence;
        const addable = Boolean(onAdd) && canAdd(day);

        return (
          <li
            key={day}
            aria-current={isToday ? "date" : undefined}
            className={cn(
              "group flex gap-4 p-3 md:min-h-64 md:flex-col md:gap-3",
              isToday && "bg-primary/[0.03]",
              holiday && !isToday && "bg-muted/50",
            )}
          >
            <div className="w-14 shrink-0 md:w-auto">
              <p
                className={cn(
                  "text-xs font-medium tracking-wide uppercase",
                  isToday ? "text-primary" : "text-muted-foreground",
                )}
              >
                {labels.weekday}
              </p>
              <p
                className={cn(
                  "mt-0.5 flex size-8 items-center justify-center rounded-full text-base font-semibold tabular-nums",
                  isToday && "bg-primary text-primary-foreground",
                )}
              >
                {labels.number}
                {isToday && <span className="sr-only"> (aujourd'hui)</span>}
              </p>
              {holiday && (
                <p className="mt-1 text-[11px] leading-tight font-medium text-muted-foreground">
                  Férié · {holiday}
                </p>
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              {absence && <AbsenceChip absence={absence} />}
              {daySlots.length > 0 && holiday ? (
                <div
                  className="space-y-2 opacity-60"
                  title="Jour férié : ces heures ne sont pas dues."
                >
                  {daySlots.map((slot) => (
                    <SlotChip
                      key={slot.id}
                      slot={slot}
                      viewer={viewer}
                      onSelect={onEdit}
                    />
                  ))}
                </div>
              ) : (
                daySlots.map((slot) => (
                  <SlotChip
                    key={slot.id}
                    slot={slot}
                    viewer={viewer}
                    onSelect={onEdit}
                  />
                ))
              )}
              {isEmpty && !addable && !holiday && (
                <p className="py-2 text-xs text-muted-foreground md:py-0">
                  Rien de prévu
                </p>
              )}
              {onAdd && addable && (
                <button
                  type="button"
                  onClick={() => onAdd(day)}
                  aria-label={`${addAriaLabel} ${labels.long}`}
                  className="flex w-full items-center justify-center gap-1 rounded-md border border-dashed border-border py-1.5 text-xs text-muted-foreground transition hover:border-border-strong hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:opacity-0 md:group-hover:opacity-100"
                >
                  <PlusIcon className="size-3.5" aria-hidden />
                  {addLabel}
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
