import { Cell, Pie, PieChart, ResponsiveContainer } from "recharts";

import type { TimeSplit } from "../breakdown";

const PARTS = [
  { key: "onSite", label: "Sur site", color: "hsl(var(--chart-1))" },
  { key: "remote", label: "Télétravail", color: "hsl(var(--chart-2))" },
  { key: "absent", label: "Absences", color: "hsl(var(--chart-4))" },
] as const;

const percent = (share: number) => `${Math.round(share * 100)} %`;

/** Share of the planned days on site, remote and absent, as a donut. */
export function TimeSplitChart({ split }: { split: TimeSplit | null }) {
  if (!split) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Aucun créneau planifié sur la période.
      </p>
    );
  }
  const data = PARTS.map((part) => ({ ...part, value: split[part.key] }));
  const summary = data
    .map((part) => `${part.label} ${percent(part.value)}`)
    .join(", ");

  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row sm:justify-center">
      <div
        role="img"
        aria-label={`Répartition du temps : ${summary}`}
        className="relative size-48 shrink-0"
      >
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              innerRadius="68%"
              outerRadius="100%"
              startAngle={90}
              endAngle={-270}
              stroke="hsl(var(--card))"
              strokeWidth={3}
              isAnimationActive={false}
            >
              {data.map((part) => (
                <Cell key={part.key} fill={part.color} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold tabular-nums">
            {percent(split.onSite)}
          </span>
          <span className="text-xs text-muted-foreground">sur site</span>
        </div>
      </div>
      <ul className="space-y-3 text-sm">
        {data.map((part) => (
          <li key={part.key} className="flex items-start gap-2">
            <span
              aria-hidden
              className="mt-1 size-2.5 shrink-0 rounded-sm"
              style={{ background: part.color }}
            />
            <span>
              <span className="block text-muted-foreground">{part.label}</span>
              <span className="font-semibold tabular-nums">
                {percent(part.value)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
