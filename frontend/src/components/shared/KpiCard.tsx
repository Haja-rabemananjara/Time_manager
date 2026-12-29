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
  /** Progress between 0 and 1, drawn as a ring next to the value. */
  gauge?: number;
  /** Value over the compared period: `short` is shown, `long` completes the trend for screen readers. */
  comparison?: { short: string; long: string; value: number | null };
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

const RING_TONES: Record<KpiStatus, string> = {
  good: "text-primary",
  warning: "text-warning",
  critical: "text-danger",
};

/** Small progress ring; decorative, the value is already written next to it. */
function GaugeRing({ value, status }: { value: number; status?: KpiStatus }) {
  const ratio = Math.min(Math.max(value, 0), 1);
  const radius = 22;
  const length = 2 * Math.PI * radius;
  return (
    <svg
      aria-hidden
      viewBox="0 0 56 56"
      className={cn(
        "size-14 shrink-0 -rotate-90",
        status ? RING_TONES[status] : "text-primary",
      )}
    >
      <circle
        cx="28"
        cy="28"
        r={radius}
        fill="none"
        strokeWidth="6"
        className="stroke-muted"
      />
      <circle
        cx="28"
        cy="28"
        r={radius}
        fill="none"
        strokeWidth="6"
        strokeLinecap="round"
        stroke="currentColor"
        strokeDasharray={`${ratio * length} ${length}`}
      />
    </svg>
  );
}

/** Generic KPI tile, driven by the API payload plus optional display hints.

Every row keeps its height whether it is filled or not, so titles, figures and
captions line up across the cards of a grid.
*/
export function KpiCard({
  label,
  value,
  unit,
  trend,
  higherIsBetter = true,
  status,
  description,
  gauge,
  comparison,
}: KpiCardProps) {
  const { label: trendLabel, icon: TrendIcon } = TRENDS[trend];
  const favorable =
    trend === "flat" ? null : (trend === "up") === higherIsBetter;

  return (
    <article className="flex h-full flex-col gap-2.5 rounded-xl border border-border bg-card p-4 shadow-soft sm:p-5">
      <div className="flex min-h-10 items-start justify-between gap-2">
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
            par rapport à {comparison?.long ?? "la période précédente"}
            {favorable === true && " (favorable)"}
            {favorable === false && " (défavorable)"}
          </span>
        </span>
      </div>
      <div className="flex min-h-14 items-center justify-between gap-3">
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
        {gauge !== undefined && <GaugeRing value={gauge} status={status} />}
      </div>
      {comparison && (
        <p className="text-xs text-muted-foreground">
          {`${comparison.short} :${NBSP}${
            comparison.value === null
              ? "pas de données"
              : `${NUMBER_FORMAT.format(comparison.value)}${NBSP}${unit}`
          }`}
        </p>
      )}
      <div className="min-h-6">
        {status && (
          <span className={cn(PILL, STATUSES[status].className)}>
            {STATUSES[status].label}
          </span>
        )}
      </div>
      {description && (
        <p className="mt-auto text-xs text-muted-foreground">{description}</p>
      )}
    </article>
  );
}
