import {
  Bar,
  BarChart,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  XAxis,
} from "recharts";

import type { ArrivalsReport } from "../hooks/use-arrivals";

const ON_TIME = "hsl(var(--chart-1))";
const LATE = "hsl(var(--chart-4))";

const label = (offset: number) =>
  offset === 0 ? "Prévu" : `${offset > 0 ? "+" : ""}${offset} min`;

/** First arrivals by 5-minute gap to the planned start, late ones in orange. */
export function ArrivalsChart({ report }: { report: ArrivalsReport }) {
  if (report.total === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Aucun jour planifié et pointé sur la période.
      </p>
    );
  }
  const late = Math.round((report.late / report.total) * 100);
  const data = report.buckets.map((bucket) => ({
    ...bucket,
    name: label(bucket.offset),
    late: bucket.offset > report.tolerance,
  }));

  return (
    <figure>
      <div
        role="img"
        aria-label={`Heures d'arrivée : ${100 - late} % à l'heure, ${late} % après la tolérance de ${report.tolerance} minutes, sur ${report.total} jours.`}
        className="h-40"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            barCategoryGap={2}
            margin={{ top: 12, right: 0, left: 0, bottom: 0 }}
          >
            <XAxis
              dataKey="name"
              tickLine={false}
              axisLine={{ stroke: "hsl(var(--border))" }}
              interval={2}
              tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
            />
            <ReferenceLine
              x="Prévu"
              stroke="hsl(var(--foreground))"
              strokeDasharray="3 3"
            />
            <Bar
              dataKey="count"
              radius={[2, 2, 0, 0]}
              isAnimationActive={false}
            >
              {data.map((bucket) => (
                <Cell key={bucket.offset} fill={bucket.late ? LATE : ON_TIME} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span
            aria-hidden
            className="size-2.5 rounded-sm"
            style={{ background: ON_TIME }}
          />
          À l'heure {100 - late} %
        </span>
        <span className="flex items-center gap-1.5">
          <span
            aria-hidden
            className="size-2.5 rounded-sm"
            style={{ background: LATE }}
          />
          Après +{report.tolerance} min {late} %
        </span>
      </figcaption>
    </figure>
  );
}
