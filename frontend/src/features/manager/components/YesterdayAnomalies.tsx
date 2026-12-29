import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDay } from "@/lib/day";

import type { Anomaly } from "../api";
import { useAnomalies } from "../hooks";
import { fullName } from "../insights";

const SECTIONS: { kind: Anomaly["kind"]; title: string }[] = [
  { kind: "missing_clock_out", title: "Départs non pointés" },
  { kind: "late_arrival", title: "Arrivées tardives" },
  { kind: "long_day", title: "Journées trop longues" },
];

/** What went wrong on the last working day, grouped by kind. */
export function YesterdayAnomalies({ teamId }: { teamId: string }) {
  const { data, isPending, isError, refetch } = useAnomalies(teamId);

  if (isError) {
    return (
      <div role="alert" className="py-6 text-center">
        <p className="text-sm">Les anomalies n'ont pas pu être chargées.</p>
        <Button variant="outline" className="mt-3" onClick={() => refetch()}>
          Réessayer
        </Button>
      </div>
    );
  }
  if (isPending) {
    return <Skeleton aria-busy="true" className="h-24 w-full rounded-lg" />;
  }

  const day = formatDay(data.date, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Journée du {day}</p>
      {data.anomalies.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted-foreground">
          Aucune anomalie.
        </p>
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {SECTIONS.map(({ kind, title }) => {
            const found = data.anomalies.filter((item) => item.kind === kind);
            return (
              <section key={kind}>
                <h3 className="text-sm font-medium">
                  {title} ({found.length})
                </h3>
                <ul className="mt-2 space-y-2 text-sm text-muted-foreground">
                  {found.map((item) => (
                    <li key={`${item.user.id}-${item.detail}`}>
                      <span className="font-medium text-foreground">
                        {fullName(item.user)}
                      </span>
                      <br />
                      {item.detail}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
