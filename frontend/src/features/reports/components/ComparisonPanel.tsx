import { useState, type ReactNode } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { SegmentedControl } from "@/components/shared/SegmentedControl";
import { Skeleton } from "@/components/ui/skeleton";

import type { KpiHistory, KpiValue } from "../api";
import type { WeekTotal } from "../breakdown";
import type { Kpi } from "../types";

import { ReportPanel } from "./ReportPanel";

const CURRENT = "hsl(var(--chart-1))";
const COMPARED = "hsl(var(--muted-foreground))";
const NUMBER = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const NBSP = String.fromCharCode(0xa0);

const format = (value: number | null, unit: string) =>
  value === null ? "–" : `${NUMBER.format(value)}${NBSP}${unit}`;

const TOOLTIP_STYLE = {
  borderRadius: 12,
  border: "1px solid hsl(var(--border))",
  background: "hsl(var(--popover))",
  fontSize: 12,
};

export type ViewKey = "kpis" | "weeks" | "months";

type Loadable<T> =
  { status: "loading" } | { status: "error" } | ({ status: "ready" } & T);

type ComparisonPanelProps = {
  kpis: Kpi[];
  currentLabel: string;
  comparedLabel: string;
  /** The compared period in a sentence, e.g. "la période précédente". */
  comparedPhrase: string;
  /** Left out when there is no team to read weeks from. */
  weeks?: { current: WeekTotal[]; compared: Loadable<{ weeks: WeekTotal[] }> };
  history: Loadable<{ history: KpiHistory }>;
  view: ViewKey;
  onViewChange: (view: ViewKey) => void;
};

function Legend({ current, compared }: { current: string; compared: string }) {
  return (
    <p
      aria-hidden
      className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground"
    >
      <span className="flex items-center gap-1.5">
        <span className="h-0.5 w-4 rounded" style={{ background: CURRENT }} />
        {current}
      </span>
      <span className="flex items-center gap-1.5">
        <span
          className="h-0 w-4 border-t-2 border-dashed"
          style={{ borderColor: COMPARED }}
        />
        {compared}
      </span>
    </p>
  );
}

function Waiting<T>({
  state,
  children,
}: {
  state: Loadable<T>;
  children: (ready: T) => ReactNode;
}) {
  if (state.status === "loading") {
    return <Skeleton aria-busy="true" className="h-56 w-full rounded-lg" />;
  }
  if (state.status === "error") {
    return (
      <p role="alert" className="py-10 text-center text-sm">
        Ces données n'ont pas pu être chargées.
      </p>
    );
  }
  return <>{children(state)}</>;
}

/** Below this gap the change is shown as stable, as on the KPI cards. */
const STABLE_GAP = 0.5;

const GAP_TONES = {
  better: "bg-success-soft text-success",
  worse: "bg-danger-soft text-danger",
  stable: "bg-muted text-muted-foreground",
};

/** "+5,7 pts", "−0,6 pt" or "+0,3 h"; a dash when one side has no data. */
function gap(kpi: Kpi) {
  if (kpi.value === null || kpi.previous === null) return null;
  const delta = Math.round((kpi.value - kpi.previous) * 10) / 10;
  const size = Math.abs(delta);
  const unit = kpi.unit === "%" ? (size >= 2 ? "pts" : "pt") : kpi.unit;
  const sign = delta > 0 ? "+" : delta < 0 ? "−" : "";
  const tone = size < STABLE_GAP ? "stable" : delta > 0 ? "better" : "worse";
  return { text: `${sign}${NUMBER.format(size)}${NBSP}${unit}`, tone } as const;
}

/** Each KPI on one row: the period shown, the compared one and the gap. */
function KpiTable({
  kpis,
  current,
  compared,
}: {
  kpis: Kpi[];
  current: string;
  compared: string;
}) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-xs text-muted-foreground">
          <th scope="col" className="pb-2 text-left font-normal">
            <span className="sr-only">Indicateur</span>
          </th>
          <th scope="col" className="pb-2 text-right font-normal">
            {current}
          </th>
          <th scope="col" className="pb-2 text-right font-normal">
            {compared}
          </th>
          <th scope="col" className="pb-2 text-right font-normal">
            Écart
          </th>
        </tr>
      </thead>
      <tbody>
        {kpis.map((kpi) => {
          const change = gap(kpi);
          return (
            <tr key={kpi.key} className="border-t border-border">
              <th scope="row" className="py-2.5 text-left font-normal">
                {kpi.label}
              </th>
              <td className="py-2.5 text-right font-medium tabular-nums">
                {format(kpi.value, kpi.unit)}
              </td>
              <td className="py-2.5 text-right text-muted-foreground tabular-nums">
                {format(kpi.previous, kpi.unit)}
              </td>
              <td className="py-2.5 text-right">
                {change ? (
                  <span
                    className={`inline-flex rounded-full px-2 py-0.5 text-xs tabular-nums ${GAP_TONES[change.tone]}`}
                  >
                    {change.text}
                  </span>
                ) : (
                  <span className="text-muted-foreground">–</span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Hours of week 1, 2, 3... of both periods, one line each. */
function WeeksChart({
  current,
  compared,
  currentLabel,
  comparedLabel,
}: {
  current: WeekTotal[];
  compared: WeekTotal[];
  currentLabel: string;
  comparedLabel: string;
}) {
  const length = Math.max(current.length, compared.length);
  if (length === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Aucune heure travaillée sur ces périodes.
      </p>
    );
  }
  const data = Array.from({ length }, (_, index) => ({
    label: `Sem. ${index + 1}`,
    current: current[index]?.hours ?? null,
    compared: compared[index]?.hours ?? null,
  }));
  const summary = data
    .map(
      (row) =>
        `${row.label} : ${format(row.current, "h")} contre ${format(row.compared, "h")}`,
    )
    .join(", ");
  return (
    <div
      role="img"
      aria-label={`Heures par semaine, ${currentLabel} contre ${comparedLabel}. ${summary}.`}
      className="h-56"
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={data}
          margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
        >
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
          />
          <YAxis
            width={56}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            tickFormatter={(value: number) => `${value} h`}
          />
          <Tooltip
            formatter={(value, name) => [
              format(Number(value), "h"),
              name === "current" ? currentLabel : comparedLabel,
            ]}
            contentStyle={TOOLTIP_STYLE}
          />
          <Line
            type="monotone"
            dataKey="compared"
            stroke={COMPARED}
            strokeWidth={1.5}
            strokeDasharray="5 4"
            dot={false}
            connectNulls
          />
          <Line
            type="monotone"
            dataKey="current"
            stroke={CURRENT}
            strokeWidth={2}
            dot={{ r: 3, fill: CURRENT, strokeWidth: 0 }}
            connectNulls
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

const SHORT_MONTH = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("fr-FR", {
    month: "short",
    year: "2-digit",
  });

const LONG_MONTH = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("fr-FR", {
    month: "long",
    year: "numeric",
  });

/** The months that have clocks: an empty month would only flatten the line. */
const monthsWithData = (history: KpiHistory) =>
  history.months.filter((month) => month.has_data);

/** The subtitle of the monthly view, from the first month with data. */
function monthsDescription(history: Loadable<{ history: KpiHistory }>) {
  if (history.status !== "ready") return "Évolution mois par mois";
  const first = monthsWithData(history.history)[0];
  return first
    ? `Évolution mois par mois depuis ${LONG_MONTH(first.month)}`
    : "Évolution mois par mois";
}

/** One KPI at a time, over the months of the last year that have data. */
function MonthsChart({ history }: { history: KpiHistory }) {
  const months = monthsWithData(history);
  const keys = history.months[0]?.kpis ?? [];
  const [key, setKey] = useState(keys[0]?.key ?? "");
  const point = (kpis: KpiValue[]) => kpis.find((kpi) => kpi.key === key);
  const chosen = keys.find((kpi) => kpi.key === key);
  if (months.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Pas encore de pointages sur cette période.
      </p>
    );
  }
  const data = months.map((month) => ({
    label: SHORT_MONTH(month.month),
    value: point(month.kpis)?.value ?? null,
  }));
  const unit = chosen?.unit ?? "";
  const summary = data
    .map((row) => `${row.label} : ${format(row.value, unit)}`)
    .join(", ");
  return (
    <div className="space-y-4">
      <SegmentedControl
        label="Indicateur"
        value={key}
        options={keys.map((kpi) => ({ value: kpi.key, label: kpi.label }))}
        onChange={setKey}
      />
      <div
        role="img"
        aria-label={`${chosen?.label ?? ""} mois par mois. ${summary}.`}
        className="h-56"
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={data}
            margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
          >
            <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            />
            <YAxis
              width={56}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
              tickFormatter={(value: number) => `${value} ${unit}`}
            />
            <Tooltip
              formatter={(value) => [
                format(Number(value), unit),
                chosen?.label,
              ]}
              contentStyle={TOOLTIP_STYLE}
            />
            <Line
              type="monotone"
              dataKey="value"
              stroke={CURRENT}
              strokeWidth={2}
              dot={{ r: 3, fill: CURRENT, strokeWidth: 0 }}
              connectNulls
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/**
 * The comparison as charts, one view at a time so the page stays light:
 * KPIs side by side, weeks of both periods, or twelve months of one KPI.
 */
export function ComparisonPanel({
  kpis,
  currentLabel,
  comparedLabel,
  comparedPhrase,
  weeks,
  history,
  view,
  onViewChange,
}: ComparisonPanelProps) {
  const views: { value: ViewKey; label: string }[] = [
    { value: "kpis", label: "Indicateurs" },
    ...(weeks ? [{ value: "weeks" as const, label: "Semaines" }] : []),
    { value: "months", label: "Par mois" },
  ];
  return (
    <ReportPanel
      title="Comparaison"
      description={
        view === "months"
          ? monthsDescription(history)
          : `${currentLabel} comparé à ${comparedPhrase}`
      }
      aside={
        <SegmentedControl
          label="Vue de la comparaison"
          value={view}
          options={views}
          onChange={onViewChange}
        />
      }
    >
      {view === "weeks" && (
        <div className="mb-4">
          <Legend current={currentLabel} compared={comparedLabel} />
        </div>
      )}
      {view === "kpis" && (
        <KpiTable kpis={kpis} current={currentLabel} compared={comparedLabel} />
      )}
      {view === "weeks" && weeks && (
        <Waiting state={weeks.compared}>
          {({ weeks: compared }) => (
            <WeeksChart
              current={weeks.current}
              compared={compared}
              currentLabel={currentLabel}
              comparedLabel={comparedLabel}
            />
          )}
        </Waiting>
      )}
      {view === "months" && (
        <Waiting state={history}>
          {({ history: ready }) => <MonthsChart history={ready} />}
        </Waiting>
      )}
    </ReportPanel>
  );
}
