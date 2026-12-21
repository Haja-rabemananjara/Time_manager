import { PresenceDot } from "@/components/shared/PresenceDot";
import { PlusIcon } from "lucide-react";

import { ROLE_LABELS } from "@/features/auth/jwt";
import type { Day } from "@/lib/day";
import { cn } from "@/lib/utils";

import { avatarColour, KIND_STYLES } from "../kinds";
import { slotKind, slotLabel, type Viewer } from "../labels";
import {
  ABSENCE_LABELS,
  personName,
  type Absence,
  type Person,
  type Schedule,
} from "../types";
import { absenceOn, dayLabels, shortTime, slotsOn } from "../week";

type Period = "morning" | "day" | "evening";

const PERIOD_LABELS: Record<Period, string> = {
  morning: "Matin",
  day: "Journée",
  evening: "Soir",
};

/** Morning: starts before 10:00 and ends by 15:30. Evening: starts from 13:00. */
// eslint-disable-next-line react-refresh/only-export-components
export function periodOf(slot: Schedule): Period {
  if (slot.planned_start >= "13:00") return "evening";
  if (slot.planned_start < "10:00" && slot.planned_end <= "15:30") {
    return "morning";
  }
  return "day";
}

function initials(person: Pick<Person, "first_name" | "last_name">) {
  return `${person.first_name[0] ?? ""}${person.last_name[0] ?? ""}`.toUpperCase();
}

export function Avatar({ person }: { person: Person }) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white",
        avatarColour(person.id),
      )}
    >
      {initials(person)}
      <PresenceDot userId={person.id} />
    </span>
  );
}

type DayPickerStripProps = {
  days: Day[];
  value: number;
  todayIndex: number;
  onChange: (index: number) => void;
};

/** The 7 days of the week, one tap to pick a day. */
export function DayPickerStrip({
  days,
  value,
  todayIndex,
  onChange,
}: DayPickerStripProps) {
  return (
    <div
      role="group"
      aria-label="Choisir le jour"
      className="grid grid-cols-7 gap-1 rounded-xl border border-border bg-card p-1.5"
    >
      {days.map((day, index) => {
        const labels = dayLabels(day);
        const selected = index === value;
        return (
          <button
            key={day}
            type="button"
            aria-pressed={selected}
            aria-label={labels.long}
            onClick={() => onChange(index)}
            className={cn(
              "flex flex-col items-center rounded-lg py-1.5 text-xs transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              selected
                ? "bg-ink text-background"
                : "text-muted-foreground hover:bg-muted",
            )}
          >
            <span className="capitalize">{labels.weekday}</span>
            <span
              className={cn(
                "text-base font-semibold tabular-nums",
                !selected && index === todayIndex && "text-primary",
                !selected && index !== todayIndex && "text-foreground",
              )}
            >
              {labels.number}
            </span>
          </button>
        );
      })}
    </div>
  );
}

type DayViewProps = {
  day: Day;
  people: Person[];
  slots: Schedule[];
  absences: Absence[];
  viewer: Viewer;
  onSelect?: (slot: Schedule) => void;
  onAdd?: (person: Person, day: Day) => void;
};

/** Who works on one day, grouped by morning, day and evening. */
export function DayView({
  day,
  people,
  slots,
  absences,
  viewer,
  onSelect,
  onAdd,
}: DayViewProps) {
  const rows = people.flatMap((person) =>
    slotsOn(slots, day, person.id).map((slot) => ({ person, slot })),
  );
  const working = new Set(
    rows.filter((row) => row.slot.type === "work").map((row) => row.person.id),
  );
  const remote = new Set(
    rows
      .filter((row) => slotKind(row.slot) === "remote")
      .map((row) => row.person.id),
  );
  const absent = people.flatMap((person) => {
    const absence = absenceOn(absences, day, person.id);
    return absence ? [{ person, absence }] : [];
  });
  const free = people.filter(
    (person) =>
      slotsOn(slots, day, person.id).length === 0 &&
      !absenceOn(absences, day, person.id),
  );

  const groups = (Object.keys(PERIOD_LABELS) as Period[])
    .map((period) => ({
      period,
      rows: rows
        .filter((row) => periodOf(row.slot) === period)
        .sort((a, b) =>
          a.slot.planned_start.localeCompare(b.slot.planned_start),
        ),
    }))
    .filter((group) => group.rows.length > 0);

  return (
    <div className="space-y-5 p-4">
      <p className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-semibold">{working.size} en poste</span>
        <span className="text-muted-foreground">
          dont {remote.size} en télétravail
        </span>
      </p>

      {groups.map((group) => (
        <section key={group.period} aria-label={PERIOD_LABELS[group.period]}>
          <h3 className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {PERIOD_LABELS[group.period]}
          </h3>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {group.rows.map(({ person, slot }) => {
              const kind = KIND_STYLES[slotKind(slot)];
              const label = slotLabel(slot, viewer);
              const start = shortTime(slot.planned_start);
              const end = shortTime(slot.planned_end);
              const inner = (
                <>
                  <Avatar person={person} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {personName(person)}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {ROLE_LABELS[person.role]}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block font-mono text-xs whitespace-nowrap tabular-nums">
                      {start}-{end}
                    </span>
                    <span
                      className={cn(
                        "mt-1 inline-block rounded-md px-1.5 py-0.5 text-[11px] font-semibold",
                        kind.tint,
                      )}
                    >
                      {label}
                    </span>
                  </span>
                </>
              );
              return (
                <li key={slot.id}>
                  {onSelect ? (
                    <button
                      type="button"
                      onClick={() => onSelect(slot)}
                      aria-label={`${personName(person)}, ${label}, de ${start} à ${end}`}
                      className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-surface-alt focus-visible:bg-surface-alt focus-visible:outline-none"
                    >
                      {inner}
                    </button>
                  ) : (
                    <div className="flex items-center gap-3 px-3 py-2.5">
                      {inner}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {absent.length > 0 && (
        <section aria-label="Absents">
          <h3 className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Absents
          </h3>
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {absent.map(({ person, absence }) => (
              <li
                key={person.id}
                className="flex items-center gap-3 px-3 py-2.5"
              >
                <Avatar person={person} />
                <span className="flex-1 truncate text-sm font-medium">
                  {personName(person)}
                </span>
                <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-semibold">
                  {ABSENCE_LABELS[absence.type]}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {onAdd && free.length > 0 && (
        <section aria-label="Sans créneau">
          <h3 className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Sans créneau
          </h3>
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {free.map((person) => (
              <li
                key={person.id}
                className="flex items-center gap-3 px-3 py-2.5"
              >
                <Avatar person={person} />
                <span className="flex-1 truncate text-sm font-medium">
                  {personName(person)}
                </span>
                <button
                  type="button"
                  onClick={() => onAdd(person, day)}
                  aria-label={`Ajouter un créneau pour ${personName(person)}, ${dayLabels(day).long}`}
                  className="flex size-8 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <PlusIcon className="size-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {groups.length === 0 && absent.length === 0 && !onAdd && (
        <p className="py-8 text-center text-sm text-muted-foreground">
          Rien de prévu ce jour-là.
        </p>
      )}
    </div>
  );
}
