import {
  MinusIcon,
  TrendingDownIcon,
  TrendingUpIcon,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";

export type KpiTrend = "up" | "down" | "flat";

/** Verdict against business thresholds. */
export type KpiStatus = "good" | "warning" | "critical";

export type KpiCardProps = {
  label: string;
  /** `null` when the period has not enough data. */
  value: number | null;
  unit: string;
  trend: KpiTrend;
  /** False when a rise is bad news; colours and words the trend accordingly. */
  higherIsBetter?: boolean;
  /** Optional verdict, spelled out so it never relies on colour alone. */
  status?: KpiStatus;
  description?: string;
};

const TRENDS: Record<KpiTrend, { label: string; icon: LucideIcon }> = {
  up: { label: "En hausse", icon: TrendingUpIcon },
  down: { label: "En baisse", icon: TrendingDownIcon },
  flat: { label: "Stable", icon: MinusIcon },
};

const STATUSES: Record<KpiStatus, { label: string; className: string }> = {
  good: { label: "Bon", className: "bg-success-soft text-success" },
  warning: { label: "À surveiller", className: "bg-warning-soft text-warning" },
  critical: { label: "Critique", className: "bg-danger-soft text-danger" },
};

const PILL =
  "inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-medium";

/** Keeps the number and its unit on the same line. */
const NBSP = String.fromCharCode(0xa0);

const NUMBER_FORMAT = new Intl.NumberFormat("fr-FR", {
  maximumFractionDigits: 1,
});

/** Generic KPI tile, driven by the API payload plus optional display hints. */
export function KpiCard({
  label,
  value,
  unit,
  trend,
  higherIsBetter = true,
  status,
  description,
}: KpiCardProps) {
  const { label: trendLabel, icon: TrendIcon } = TRENDS[trend];
  const favorable =
    trend === "flat" ? null : (trend === "up") === higherIsBetter;

  return (
    <article className="flex flex-col gap-2.5 rounded-xl border border-border bg-card p-4 shadow-soft sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm text-muted-foreground">{label}</h2>
        <span
          className={cn(
            PILL,
            favorable === null && "bg-muted text-muted-foreground",
            favorable === true && "bg-success-soft text-success",
            favorable === false && "bg-danger-soft text-danger",
          )}
        >
          <TrendIcon className="size-3" aria-hidden />
          {trendLabel}
          <span className="sr-only">
            {" "}
            par rapport à la période précédente
            {favorable === true && " (favorable)"}
            {favorable === false && " (défavorable)"}
          </span>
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
      {(status || description) && (
        <div className="flex flex-wrap items-center gap-2">
          {status && (
            <span className={cn(PILL, STATUSES[status].className)}>
              {STATUSES[status].label}
            </span>
          )}
          {description && (
            <p className="text-xs text-muted-foreground">{description}</p>
          )}
        </div>
      )}
    </article>
  );
}
