import type { SitePresence } from "../breakdown";

const WEEKDAYS = ["Lun.", "Mar.", "Mer.", "Jeu.", "Ven."];

const percent = (share: number) => Math.round(share * 100);

/** Directions by weekday: the darker the cell, the more time spent on site. */
export function SitePresenceHeatmap({ teams }: { teams: SitePresence[] }) {
  const cells = teams.flatMap((team) => team.days);
  if (cells.every((share) => share === null)) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Aucun créneau planifié sur la période.
      </p>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[22rem] border-separate border-spacing-1 text-sm">
        <caption className="sr-only">
          Part du temps planifié passé sur site, par direction et par jour
        </caption>
        <thead>
          <tr>
            <th scope="col" className="sr-only">
              Direction
            </th>
            {WEEKDAYS.map((day) => (
              <th
                key={day}
                scope="col"
                className="pb-1 text-center text-xs font-normal text-muted-foreground"
              >
                {day}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {teams.map((team) => (
            <tr key={team.id}>
              <th
                scope="row"
                className="max-w-32 truncate pr-2 text-left font-normal"
              >
                {team.name}
              </th>
              {team.days.map((share, index) => (
                <td
                  key={WEEKDAYS[index]}
                  className="h-9 rounded-md text-center text-xs font-medium tabular-nums"
                  style={
                    share === null
                      ? { background: "hsl(var(--muted))" }
                      : {
                          background: `hsl(var(--chart-1) / ${0.15 + share * 0.85})`,
                          color:
                            share > 0.55
                              ? "hsl(var(--primary-foreground))"
                              : "hsl(var(--foreground))",
                        }
                  }
                >
                  {share === null ? (
                    <span className="text-muted-foreground">–</span>
                  ) : (
                    `${percent(share)} %`
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
