import { formatMinutes } from "@/features/dashboard/format";

import type { OvertimeLeader } from "../breakdown";

const hours = (value: number) => formatMinutes(Math.round(value * 60));

/** People with the most hours above their contract over the period. */
export function OvertimeLeaders({ people }: { people: OvertimeLeader[] }) {
  if (people.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Aucune heure supplémentaire sur la période.
      </p>
    );
  }
  const most = people[0].hours;
  return (
    <ul className="space-y-3 text-sm">
      {people.map((person) => (
        <li
          key={person.id}
          className="grid grid-cols-[minmax(0,1fr)_minmax(0,8rem)_4rem] items-center gap-3"
        >
          <span className="truncate">{person.name}</span>
          <span
            role="progressbar"
            aria-label={`Heures supplémentaires de ${person.name}`}
            aria-valuenow={Math.round(person.hours * 10) / 10}
            aria-valuemin={0}
            aria-valuemax={Math.round(most * 10) / 10}
            className="h-2 rounded-full bg-muted"
          >
            <span
              className="block h-full rounded-full bg-warning"
              style={{ width: `${(person.hours / most) * 100}%` }}
            />
          </span>
          <span className="text-right tabular-nums">
            +{hours(person.hours)}
          </span>
        </li>
      ))}
    </ul>
  );
}
