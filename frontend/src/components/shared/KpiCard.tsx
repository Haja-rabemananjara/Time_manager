import {
  MinusIcon,
  TrendingDownIcon,
  TrendingUpIcon,
  type LucideIcon,
} from "lucide-react";

export type KpiTrend = "up" | "down" | "flat";

export type KpiCardProps = {
  label: string;
  /** `null` when the period has not enough data. */
  value: number | null;
  unit: string;
  trend: KpiTrend;
};

const TRENDS: Record<KpiTrend, { label: string; icon: LucideIcon }> = {
  up: { label: "En hausse", icon: TrendingUpIcon },
  down: { label: "En baisse", icon: TrendingDownIcon },
  flat: { label: "Stable", icon: MinusIcon },
};

const NUMBER_FORMAT = new Intl.NumberFormat("fr-FR", {
  maximumFractionDigits: 1,
});

/** Generic KPI tile, driven only by the API payload. */
export function KpiCard({ label, value, unit, trend }: KpiCardProps) {
  const { label: trendLabel, icon: TrendIcon } = TRENDS[trend];

  return (
    <article className="rounded-xl border border-border bg-card p-4 shadow-soft sm:p-5">
      <h2 className="text-sm leading-snug text-muted-foreground">{label}</h2>
      <p className="mt-3 text-2xl font-semibold tracking-tight tabular-nums">
        {value === null ? (
          <>
            <span aria-hidden>–</span>
            <span className="sr-only">Pas assez de données</span>
          </>
        ) : (
          `${NUMBER_FORMAT.format(value)}\u00a0${unit}`
        )}
      </p>
      <p className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground">
        <TrendIcon className="size-3.5" aria-hidden />
        {trendLabel}
        <span className="sr-only"> par rapport à la période précédente</span>
      </p>
    </article>
  );
}
