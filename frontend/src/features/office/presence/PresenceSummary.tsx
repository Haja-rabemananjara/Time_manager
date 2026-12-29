import {
  STATUS_META,
  STATUS_ORDER,
  type PresenceSummary as Summary,
} from "./model";

type Props = { summary: Summary };

/**
 * Counters and legend. Every number comes from the entries the page holds;
 * the legend lists only the statuses the backend can produce.
 */
export function PresenceSummary({ summary }: Props) {
  return (
    <section aria-labelledby="presence-summary-title" className="space-y-4">
      <h2 id="presence-summary-title" className="text-sm font-semibold">
        Présence aujourd'hui
      </h2>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border bg-card p-3">
          <p className="text-xs text-muted-foreground">Comptes visibles</p>
          <p className="text-2xl font-semibold tabular-nums">{summary.total}</p>
          <div className="mt-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Taux de présence</span>
              <span className="font-medium text-foreground">
                {summary.percent} %
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Taux de présence"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={summary.percent}
              className="mt-1 h-2 overflow-hidden rounded-full bg-muted"
            >
              <div
                className="h-full rounded-full bg-emerald-500 transition-[width] duration-500"
                style={{ width: `${summary.percent}%` }}
              />
            </div>
          </div>
        </div>

        {STATUS_ORDER.map((status) => {
          const meta = STATUS_META[status];
          const Icon = meta.icon;
          return (
            <div key={status} className="rounded-lg border bg-card p-3">
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <Icon aria-hidden="true" className="size-3.5" />
                {meta.label}
              </p>
              <p className="text-2xl font-semibold tabular-nums">
                {summary.counts[status]}
              </p>
            </div>
          );
        })}
      </div>

      <ul
        aria-label="Légende des statuts"
        className="flex flex-wrap gap-x-4 gap-y-2 text-xs"
      >
        {STATUS_ORDER.map((status) => {
          const meta = STATUS_META[status];
          const Icon = meta.icon;
          return (
            <li key={status} className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className={`size-2.5 rounded-full ${meta.swatch}`}
              />
              <Icon
                aria-hidden="true"
                className="size-3.5 text-muted-foreground"
              />
              <span>{meta.label}</span>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">
        Réunions et déplacements ne sont pas affichés : l'application ne dispose
        d'aucune donnée pour eux.
      </p>
    </section>
  );
}
