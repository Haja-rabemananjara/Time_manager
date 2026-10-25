import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";

import type { DirectionCompletion } from "../breakdown";

const percent = (ratio: number) => Math.round(ratio * 100);

/** Hours worked against the contracts, per direction, with the 100 % goal. */
export function TeamCompletionChart({
  teams,
}: {
  teams: DirectionCompletion[];
}) {
  const data = teams
    .filter((team) => team.ratio !== null)
    .map((team) => ({ name: team.name, value: percent(team.ratio!) }));
  if (data.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Aucun contrat pour calculer le taux de réalisation.
      </p>
    );
  }
  const low = Math.min(90, ...data.map((team) => team.value)) - 5;
  const high = Math.max(105, ...data.map((team) => team.value)) + 5;
  const summary = data.map((team) => `${team.name} ${team.value} %`).join(", ");

  return (
    <figure>
      <div
        role="img"
        aria-label={`Taux de réalisation par direction : ${summary}`}
        className="h-56"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 20, right: 8, left: 0, bottom: 0 }}
          >
            <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
            <XAxis
              dataKey="name"
              tickLine={false}
              axisLine={false}
              interval={0}
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            />
            <YAxis
              width={44}
              domain={[Math.max(0, low), high]}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
              tickFormatter={(value: number) => `${value} %`}
            />
            <ReferenceLine
              y={100}
              stroke="hsl(var(--foreground))"
              strokeWidth={1.5}
            />
            <Bar
              dataKey="value"
              fill="hsl(var(--chart-1))"
              radius={[4, 4, 0, 0]}
              maxBarSize={48}
              isAnimationActive={false}
            >
              <LabelList
                dataKey="value"
                position="top"
                formatter={(value) => `${value} %`}
                style={{ fontSize: 11, fill: "hsl(var(--foreground))" }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="mt-2 text-xs text-muted-foreground">
        Le trait marque l'objectif de 100 % des heures prévues par les contrats.
      </figcaption>
    </figure>
  );
}
