import { formatMinutes } from "@/features/dashboard/format";

import type { TeamShare } from "../breakdown";

const hours = (value: number) => formatMinutes(Math.round(value * 60));

/** Share of the period's hours per team. */
export function TeamDistribution({ teams }: { teams: TeamShare[] }) {
  if (teams.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Aucune équipe à afficher.
      </p>
    );
  }
  return (
    <ul className="space-y-4">
      {teams.map((team) => {
        const percent = Math.round(team.share * 100);
        return (
          <li key={team.id}>
            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
              <span className="truncate font-medium">{team.name}</span>
              <span className="shrink-0 text-muted-foreground tabular-nums">
                {hours(team.hours)} · {percent} %
              </span>
            </div>
            <div
              role="progressbar"
              aria-label={`Part des heures de ${team.name}`}
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-2 rounded-full bg-muted"
            >
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${percent}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
