import { Skeleton } from "@/components/ui/skeleton";
import { formatInstant, formatTime } from "@/lib/day";

import { useAnomalies } from "../hooks";
import { fullName } from "../insights";

/** Forgotten departures the team still has to declare, oldest first. */
export function UndeclaredDepartures({ teamId }: Readonly<{ teamId: string }>) {
  const { data, isError } = useAnomalies(teamId);

  if (isError) {
    return (
      <p role="alert" className="py-4 text-center text-sm">
        Les départs oubliés n'ont pas pu être chargés.
      </p>
    );
  }
  if (!data) {
    return <Skeleton aria-busy="true" className="h-16 w-full rounded-lg" />;
  }
  if (data.undeclared.length === 0) {
    return (
      <p className="py-4 text-center text-sm text-muted-foreground">
        Aucun départ à déclarer.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-border text-sm">
      {data.undeclared.map(({ id, user, clock_in }) => (
        <li
          key={id}
          className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0"
        >
          <span>
            <span className="font-medium">{fullName(user)}</span>
            <span className="block text-muted-foreground first-letter:uppercase">
              {formatInstant(clock_in, {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
              , arrivée à {formatTime(clock_in)}
            </span>
          </span>
          <span className="text-muted-foreground">
            En attente de {user.first_name || "la personne"}
          </span>
        </li>
      ))}
    </ul>
  );
}
