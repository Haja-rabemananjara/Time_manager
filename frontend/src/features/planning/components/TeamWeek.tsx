import { PlusIcon } from "lucide-react";
import { useState } from "react";

import { toDateKey } from "@/features/dashboard/format";
import { cn } from "@/lib/utils";

import { personName, type Absence, type Person, type Schedule } from "../types";
import { absenceOn, dayLabels, slotsOn } from "../week";
import type { Viewer } from "../labels";
import { AbsenceChip, SlotChip } from "./SlotChip";

type TeamWeekProps = {
  days: Date[];
  today: Date;
  people: Person[];
  slots: Schedule[];
  absences: Absence[];
  viewer: Viewer;
  onAdd: (person: Person, day: Date) => void;
  onEdit: (slot: Schedule) => void;
};

function AddButton({
  person,
  day,
  onAdd,
  className,
}: {
  person: Person;
  day: Date;
  onAdd: TeamWeekProps["onAdd"];
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onAdd(person, day)}
      aria-label={`Ajouter un créneau pour ${personName(person)}, ${dayLabels(day).long}`}
      className={cn(
        "flex items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        className,
      )}
    >
      <PlusIcon className="size-3.5" aria-hidden />
    </button>
  );
}

/** Everyone the viewer plans, one row per person: a grid on wide screens, one day at a time on a phone. */
export function TeamWeek({
  days,
  today,
  people,
  slots,
  absences,
  viewer,
  onAdd,
  onEdit,
}: TeamWeekProps) {
  const todayKey = toDateKey(today);
  const todayIndex = days.findIndex((day) => toDateKey(day) === todayKey);
  const [picked, setPicked] = useState<number | null>(null);
  const dayIndex = picked ?? Math.max(todayIndex, 0);
  const pickedDay = days[dayIndex];

  return (
    <>
      {/* Wide screens: the whole week. */}
      <div
        role="table"
        aria-label="Planning de l'équipe"
        className="hidden md:block"
      >
        <div
          role="row"
          className="grid grid-cols-[9rem_repeat(7,minmax(0,1fr))] border-b border-border xl:grid-cols-[12rem_repeat(7,minmax(0,1fr))]"
        >
          <div
            role="columnheader"
            className="p-3 text-xs font-medium text-muted-foreground"
          >
            Collaborateur
          </div>
          {days.map((day) => {
            const labels = dayLabels(day);
            const isToday = toDateKey(day) === todayKey;
            return (
              <div
                key={day.toISOString()}
                role="columnheader"
                aria-label={labels.long}
                className={cn(
                  "border-l border-border p-3 text-xs font-medium",
                  isToday ? "text-primary" : "text-muted-foreground",
                )}
              >
                <span className="uppercase">{labels.weekday}</span>{" "}
                <span className="tabular-nums">{labels.number}</span>
              </div>
            );
          })}
        </div>

        {people.map((person) => (
          <div
            key={person.id}
            role="row"
            className="grid grid-cols-[9rem_repeat(7,minmax(0,1fr))] border-b border-border last:border-b-0 xl:grid-cols-[12rem_repeat(7,minmax(0,1fr))]"
          >
            <div role="rowheader" className="min-w-0 p-3">
              <p className="truncate text-sm font-medium">
                {personName(person)}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {person.email}
              </p>
            </div>
            {days.map((day) => {
              const daySlots = slotsOn(slots, day, person.id);
              const absence = absenceOn(absences, day, person.id);
              return (
                <div
                  key={day.toISOString()}
                  role="cell"
                  className={cn(
                    "group flex min-h-16 flex-col gap-1 border-l border-border p-1.5",
                    toDateKey(day) === todayKey && "bg-surface-alt",
                  )}
                >
                  {absence && <AbsenceChip absence={absence} compact />}
                  {daySlots.map((slot) => (
                    <SlotChip
                      key={slot.id}
                      slot={slot}
                      viewer={viewer}
                      compact
                      onSelect={onEdit}
                      context={`${personName(person)}, ${dayLabels(day).long}`}
                    />
                  ))}
                  <AddButton
                    person={person}
                    day={day}
                    onAdd={onAdd}
                    className={cn(
                      "h-7 w-full",
                      daySlots.length > 0 || absence
                        ? "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                        : "flex-1",
                    )}
                  />
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {/* Phones: pick a day, then see everyone for that day. */}
      <div className="md:hidden">
        <div
          role="group"
          aria-label="Choisir le jour"
          className="grid grid-cols-7 gap-1 border-b border-border p-2"
        >
          {days.map((day, index) => {
            const labels = dayLabels(day);
            const selected = index === dayIndex;
            return (
              <button
                key={day.toISOString()}
                type="button"
                aria-pressed={selected}
                aria-label={labels.long}
                onClick={() => setPicked(index)}
                className={cn(
                  "flex flex-col items-center rounded-md py-1.5 text-xs transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  selected
                    ? "bg-primary-soft font-semibold text-primary"
                    : "text-muted-foreground hover:bg-muted",
                )}
              >
                <span className="uppercase">{labels.weekday.slice(0, 3)}</span>
                <span className="text-sm tabular-nums">{labels.number}</span>
              </button>
            );
          })}
        </div>

        <ul className="divide-y divide-border">
          {people.map((person) => {
            const daySlots = slotsOn(slots, pickedDay, person.id);
            const absence = absenceOn(absences, pickedDay, person.id);
            return (
              <li key={person.id} className="flex gap-3 p-3">
                <div className="w-28 min-w-0 shrink-0">
                  <p className="truncate text-sm font-medium">
                    {personName(person)}
                  </p>
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  {absence && <AbsenceChip absence={absence} compact />}
                  {daySlots.map((slot) => (
                    <SlotChip
                      key={slot.id}
                      slot={slot}
                      viewer={viewer}
                      compact
                      onSelect={onEdit}
                      context={personName(person)}
                    />
                  ))}
                  {daySlots.length === 0 && !absence && (
                    <p className="pt-1 text-xs text-muted-foreground">
                      Rien de prévu
                    </p>
                  )}
                </div>
                <AddButton
                  person={person}
                  day={pickedDay}
                  onAdd={onAdd}
                  className="size-8 shrink-0 border border-border"
                />
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
