import { useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { SegmentedControl } from "@/components/shared/SegmentedControl";
import { Skeleton } from "@/components/ui/skeleton";
import { addDays, isoWeek, startOfWeek } from "@/lib/day";

import { useReportQuery } from "../hooks/use-report-query";
import type { ReportTeam } from "../hooks/use-report-teams";

import { ReportPanel } from "./ReportPanel";

type Indicator = "avg_hours" | "gap_hours" | "violations" | "remote_percent";

/** GET /v1/reports/team/{id}/trends/?from=&to= */
export type TeamTrends = {
  min_people: number;
  thresholds: {
    violations: number;
    gap_hours: number;
    remote_percent: number | null;
  };
  weeks: ({
    week_start: string;
    /** Too few people clocked in: the server sends no figure. */
    hidden: boolean;
    alerts: string[];
  } & Record<Indicator, number | null>)[];
};

const TREND_WEEKS = 12;

const INDICATORS: { value: Indicator; label: string; unit: string }[] = [
  { value: "avg_hours", label: "Heures par personne", unit: "h" },
  { value: "gap_hours", label: "Écart au contrat", unit: "h" },
  { value: "violations", label: "Dépassements légaux", unit: "" },
  { value: "remote_percent", label: "Télétravail", unit: "%" },
];

const COLOR = "hsl(var(--chart-1))";
const LIMIT = "hsl(var(--danger))";
const TICK = { fontSize: 11, fill: "hsl(var(--muted-foreground))" };
const NUMBER = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

const format = (value: number | null, unit: string) =>
  value === null ? "–" : `${NUMBER.format(value)} ${unit}`.trim();

const weekLabel = (weekStart: string) => `Sem. ${isoWeek(weekStart)}`;

const hasWeeks = (data: TeamTrends) => Array.isArray(data?.weeks);

/** Where the alert lines go; the legal limit is zero, the axis already shows it. */
function limitLines(indicator: Indicator, limits: TeamTrends["thresholds"]) {
  if (indicator === "gap_hours") return [limits.gap_hours, -limits.gap_hours];
  if (indicator === "remote_percent" && limits.remote_percent !== null) {
    return [limits.remote_percent];
  }
  return [];
}

function TrendChart({ data }: { data: TeamTrends }) {
  const [indicator, setIndicator] = useState<Indicator>("avg_hours");
  const chosen = INDICATORS.find((item) => item.value === indicator)!;
  const rows = data.weeks.map((week) => ({
    label: weekLabel(week.week_start),
    value: week[indicator],
    alert: week.alerts.includes(indicator),
  }));
  const hidden = data.weeks.filter((week) => week.hidden).length;
  const alerts = rows.filter((row) => row.alert).map((row) => row.label);

  if (hidden === data.weeks.length) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Pas assez de données : il faut une semaine terminée où au moins{" "}
        {data.min_people} personnes ont pointé.
      </p>
    );
  }

  const summary = rows
    .map((row) => `${row.label} : ${format(row.value, chosen.unit)}`)
    .join(", ");
  return (
    <div className="space-y-4">
      <SegmentedControl
        label="Indicateur de tendance"
        value={indicator}
        options={INDICATORS}
        onChange={setIndicator}
      />
      <div
        role="img"
        aria-label={`${chosen.label}, semaine par semaine. ${summary}.`}
        className="h-56"
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={rows}
            margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
          >
            <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tick={TICK}
            />
            <YAxis
              width={56}
              tickLine={false}
              axisLine={false}
              tick={TICK}
              allowDecimals={indicator !== "violations"}
              tickFormatter={(value: number) => format(value, chosen.unit)}
            />
            <Tooltip
              formatter={(value) => [
                format(Number(value), chosen.unit),
                chosen.label,
              ]}
              contentStyle={{
                borderRadius: 12,
                border: "1px solid hsl(var(--border))",
                background: "hsl(var(--popover))",
                fontSize: 12,
              }}
            />
            {limitLines(indicator, data.thresholds).map((limit) => (
              <ReferenceLine
                key={limit}
                y={limit}
                stroke={LIMIT}
                strokeDasharray="5 4"
                ifOverflow="extendDomain"
              />
            ))}
            <Line
              type="linear"
              dataKey="value"
              stroke={COLOR}
              strokeWidth={2}
              dot={{ r: 3, fill: COLOR, strokeWidth: 0 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="space-y-1 text-sm text-muted-foreground">
        {alerts.length > 0 && (
          <p className="text-danger">
            Seuil d'alerte dépassé : {alerts.join(", ")}
          </p>
        )}
        {hidden > 0 && (
          <p>
            {hidden} semaine{hidden > 1 ? "s" : ""} masquée
            {hidden > 1 ? "s" : ""} : moins de {data.min_people} personnes ont
            pointé.
          </p>
        )}
      </div>
    </div>
  );
}

/** Averages of one team over the last finished weeks, never per person. */
export function TeamTrendsPanel({
  team,
  to,
}: {
  team: ReportTeam;
  to: string;
}) {
  const from = addDays(startOfWeek(addDays(to, 1)), -7 * TREND_WEEKS);
  const state = useReportQuery<TeamTrends>(
    `/v1/reports/team/${team.id}/trends/`,
    from,
    to,
    undefined,
    true,
    hasWeeks,
  );

  return (
    <ReportPanel
      title="Tendances de l'équipe"
      description={`${team.name} · moyennes des ${TREND_WEEKS} dernières semaines terminées, sans donnée individuelle`}
    >
      {state.status === "loading" && (
        <Skeleton aria-busy="true" className="h-56 w-full rounded-lg" />
      )}
      {state.status === "error" && (
        <p role="alert" className="py-10 text-center text-sm">
          Les tendances n'ont pas pu être chargées.
        </p>
      )}
      {state.status === "ready" && <TrendChart data={state.data} />}
    </ReportPanel>
  );
}
