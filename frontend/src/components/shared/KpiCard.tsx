import {
  MinusIcon,
  TrendingDownIcon,
  TrendingUpIcon,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";

export type KpiTrend = "up" | "down" | "flat";

export type KpiCardProps = {
  label: string;
  /** `null` when the period has not enough data. */
  value: number | null;
  unit: string;
  trend: KpiTrend;
};

const TRENDS: Record<
  KpiTrend,
  { label: string; icon: LucideIcon; className: string }
> = {
  up: {
    label: "En hausse",
    icon: TrendingUpIcon,
    className: "bg-success-soft text-success",
  },
  down: {
    label: "En baisse",
    icon: TrendingDownIcon,
    className: "bg-danger-soft text-danger",
  },
  flat: {
    label: "Stable",
    icon: MinusIcon,
    className: "bg-muted text-muted-foreground",
  },
};

/** Keeps the number and its unit on the same line. */
const NBSP = String.fromCharCode(0xa0);

const NUMBER_FORMAT = new Intl.NumberFormat("fr-FR", {
  maximumFractionDigits: 1,
});

/** Generic KPI tile, driven only by the API payload. */
export function KpiCard({ label, value, unit, trend }: KpiCardProps) {
  const { label: trendLabel, icon: TrendIcon, className } = TRENDS[trend];

  return (
    <article className="flex flex-col gap-2.5 rounded-xl border border-border bg-card p-4 shadow-soft sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm text-muted-foreground">{label}</h2>
        <span
          className={cn(
            "inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-medium",
            className,
          )}
        >
          <TrendIcon className="size-3" aria-hidden />
          {trendLabel}
          <span className="sr-only"> par rapport à la période précédente</span>
        </span>
      </div>
      <p className="text-2xl font-semibold tracking-tight tabular-nums">
        {value === null ? (
          <>
            <span aria-hidden>–</span>
            <span className="sr-only">Pas assez de données</span>
          </>
        ) : (
          `${NUMBER_FORMAT.format(value)}${NBSP}${unit}`
        )}
      </p>
    </article>
  );
}
