import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { formatMinutes } from "@/features/dashboard/format";

import type { WeekTotal } from "../breakdown";

const hours = (value: number) => formatMinutes(Math.round(value * 60));

const REALISED = "hsl(var(--chart-1))";
const PLANNED = "hsl(var(--muted-foreground))";

/** Hours worked per week against the hours due by the contracts. */
export function WeeklyHoursChart({ weeks }: { weeks: WeekTotal[] }) {
  if (weeks.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Aucune heure travaillée sur cette période.
      </p>
    );
  }
  const summary = weeks
    .map(
      (week) =>
        `${week.label} (${week.range}) : ${hours(week.hours)}` +
        (week.planned === null ? "" : ` pour ${hours(week.planned)} prévues`),
    )
    .join(", ");
  const last =
    [...weeks].reverse().find((week) => !week.partial) ?? weeks.at(-1)!;
  const ratio =
    last.planned && last.planned > 0
      ? Math.round((last.hours / last.planned) * 100)
      : null;
  const hasPlanned = weeks.some((week) => week.planned !== null);

  return (
    <figure>
      <div className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="text-3xl font-semibold tracking-tight tabular-nums">
          {hours(last.hours)}
        </p>
        <p className="text-sm text-muted-foreground">
          {last.label.toLowerCase()}
          {ratio !== null && ` · ${ratio} % du prévu`}
        </p>
        <p
          aria-hidden
          className="ml-auto flex items-center gap-4 text-xs text-muted-foreground"
        >
          <span className="flex items-center gap-1.5">
            <span
              className="h-0.5 w-4 rounded"
              style={{ background: REALISED }}
            />
            Réalisé
          </span>
          {hasPlanned && (
            <span className="flex items-center gap-1.5">
              <span
                className="h-0 w-4 border-t-2 border-dashed"
                style={{ borderColor: PLANNED }}
              />
              Prévu
            </span>
          )}
        </p>
      </div>
      <div
        role="img"
        aria-label={`Heures travaillées par semaine, en heures. ${summary}.`}
        className="h-56"
      >
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={weeks}
            margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
          >
            <defs>
              <linearGradient id="realised-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={REALISED} stopOpacity={0.25} />
                <stop offset="100%" stopColor={REALISED} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid
              vertical={false}
              stroke="hsl(var(--border))"
              strokeDasharray="0"
            />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            />
            <YAxis
              width={44}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
              tickFormatter={(value: number) => `${value} h`}
            />
            <Tooltip
              formatter={(value, name) => [
                hours(Number(value)),
                name === "planned" ? "Prévu" : "Réalisé",
              ]}
              labelFormatter={(label, payload) =>
                `${label} · ${payload?.[0]?.payload?.range ?? ""}`
              }
              contentStyle={{
                borderRadius: 12,
                border: "1px solid hsl(var(--border))",
                background: "hsl(var(--popover))",
                fontSize: 12,
              }}
            />
            <Area
              type="monotone"
              dataKey="hours"
              stroke={REALISED}
              strokeWidth={2}
              fill="url(#realised-fill)"
              dot={{ r: 3, fill: REALISED, strokeWidth: 0 }}
            />
            {hasPlanned && (
              <Line
                type="monotone"
                dataKey="planned"
                stroke={PLANNED}
                strokeWidth={1.5}
                strokeDasharray="5 4"
                dot={false}
              />
            )}
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="mt-2 text-xs text-muted-foreground">
        {weeks.some((week) => week.partial) &&
          "Les semaines coupées par la période ou par aujourd'hui sont partielles."}
      </figcaption>
    </figure>
  );
}
