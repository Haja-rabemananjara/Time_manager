import { DownloadIcon, PrinterIcon, RefreshCwIcon } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

import { KpiCard } from "@/components/shared/KpiCard";
import { SegmentedControl } from "@/components/shared/SegmentedControl";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser } from "@/features/auth/token-storage";
import { toDateKey } from "@/features/dashboard/format";
import { cn } from "@/lib/utils";

import {
  useGlobalReport,
  type GlobalReportState,
} from "./hooks/use-global-report";
import { collaboratorRows, teamShares, toCsv, weeklyTotals } from "./breakdown";
import { CollaboratorTable } from "./components/CollaboratorTable";
import { ReportPanel } from "./components/ReportPanel";
import { TeamDistribution } from "./components/TeamDistribution";
import { WeeklyHoursChart } from "./components/WeeklyHoursChart";
import { kpiHints } from "./kpiConfig";
import { useReportTeams } from "./hooks/use-report-teams";
import {
  useTeamBreakdown,
  type BreakdownState,
} from "./hooks/use-team-breakdown";
import { formatDay, PERIODS, periodRange, type PeriodKey } from "./period";

const SELF = "self";
const ALL = "all";

/** Only the report is printed: no menu, top bar nor buttons. */
const PRINT_STYLE = `@media print {
  body * { visibility: hidden; }
  #report-print, #report-print * { visibility: visible; }
  #report-print { position: absolute; inset: 0 auto auto 0; width: 100%; }
}`;

function downloadCsv(content: string, filename: string) {
  // The BOM lets Excel read the accents correctly.
  const blob = new Blob([`\ufeff${content}`], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** Single-choice chips to filter the team sections. */
function TeamChips({
  value,
  options,
  onChange,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Filtrer par équipe"
      className="flex flex-wrap gap-2 print:hidden"
    >
      {options.map((option) => (
        <Button
          key={option.value}
          type="button"
          variant="outline"
          size="sm"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className="rounded-full aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-background"
        >
          {option.label}
        </Button>
      ))}
    </div>
  );
}

function Pending({
  state,
  onRetry,
  children,
}: {
  state: BreakdownState;
  onRetry: () => void;
  children: () => ReactNode;
}) {
  if (state.status === "loading") {
    return <Skeleton aria-busy="true" className="h-48 w-full rounded-lg" />;
  }
  if (state.status === "error") {
    return (
      <div role="alert" className="py-8 text-center">
        <p className="text-sm">Ces données n'ont pas pu être chargées.</p>
        <Button variant="outline" className="mt-3" onClick={onRetry}>
          <RefreshCwIcon aria-hidden />
          Réessayer
        </Button>
      </div>
    );
  }
  return <>{children()}</>;
}

/** Global report page: one card per KPI sent by the API. */
export function ReportsPage() {
  const user = getCurrentUser();
  const teams = useReportTeams(user);
  const [period, setPeriod] = useState<PeriodKey>("month");
  const [target, setTarget] = useState(SELF);

  const { from, to } = periodRange(period);
  const { state, reload } = useGlobalReport(
    from,
    to,
    target === SELF ? undefined : target,
  );
  const today = toDateKey(new Date());
  const [teamFilter, setTeamFilter] = useState(ALL);
  const breakdown = useTeamBreakdown(teams, from, to);

  const sections = useMemo(() => {
    if (breakdown.state.status !== "ready") return null;
    const data = breakdown.state.data;
    const allRows = collaboratorRows(data, { from, to }, today);
    const rows =
      teamFilter === ALL
        ? allRows
        : allRows.filter((row) => row.teamId === teamFilter);
    const ids = teamFilter === ALL ? null : new Set(rows.map((row) => row.id));
    return {
      rows,
      shares: teamShares(data.reports),
      weeks: weeklyTotals(data.employees, ids, { from, to }, today),
    };
  }, [breakdown.state, teamFilter, from, to, today]);

  const filterLabel =
    teamFilter === ALL
      ? "Toutes les équipes"
      : (teams.find((team) => team.id === teamFilter)?.name ?? "");

  return (
    <div id="report-print" className="mx-auto max-w-6xl">
      <style>{PRINT_STYLE}</style>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Rapports</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Du {formatDay(from)} au {formatDay(to)}, comparé à la période
            précédente.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <SegmentedControl
            label="Période"
            value={period}
            options={PERIODS.map(({ key, label }) => ({ value: key, label }))}
            onChange={setPeriod}
          />
          {teams.length > 0 && (
            <>
              <Button
                variant="outline"
                disabled={!sections}
                onClick={() =>
                  sections &&
                  downloadCsv(toCsv(sections.rows), `rapport-${from}-${to}.csv`)
                }
              >
                <DownloadIcon aria-hidden />
                Exporter en CSV
              </Button>
              <Button onClick={() => window.print()}>
                <PrinterIcon aria-hidden />
                Télécharger le PDF
              </Button>
            </>
          )}
        </div>
      </header>

      {teams.length > 0 && (
        <div className="mb-6 max-w-xs space-y-2 print:hidden">
          <Label htmlFor="report-target">Périmètre</Label>
          <Select value={target} onValueChange={setTarget}>
            <SelectTrigger id="report-target" className="w-full bg-card">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SELF}>Mes indicateurs</SelectItem>
              {teams.map((team) => (
                <SelectItem key={team.id} value={`team:${team.id}`}>
                  Équipe {team.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <ReportBody state={state} onRetry={reload} />

      {teams.length > 0 && (
        <div className="mt-6 space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <ReportPanel
              title="Heures travaillées par semaine"
              description={`${filterLabel} · les semaines incomplètes sont plus claires`}
            >
              <Pending state={breakdown.state} onRetry={breakdown.reload}>
                {() => <WeeklyHoursChart weeks={sections?.weeks ?? []} />}
              </Pending>
            </ReportPanel>
            <ReportPanel
              title="Répartition par équipe"
              description="Part des heures de la période"
            >
              <Pending state={breakdown.state} onRetry={breakdown.reload}>
                {() => <TeamDistribution teams={sections?.shares ?? []} />}
              </Pending>
            </ReportPanel>
          </div>

          <ReportPanel
            title="Détail par collaborateur"
            className="p-0 sm:p-0 [&>div:first-child]:px-5 [&>div:first-child]:pt-5 sm:[&>div:first-child]:px-6 sm:[&>div:first-child]:pt-6"
            aside={
              <TeamChips
                value={teamFilter}
                onChange={setTeamFilter}
                options={[
                  { value: ALL, label: "Toutes les équipes" },
                  ...teams.map((team) => ({
                    value: team.id,
                    label: team.name,
                  })),
                ]}
              />
            }
          >
            <div
              className={cn(breakdown.state.status !== "ready" && "px-5 pb-5")}
            >
              <Pending state={breakdown.state} onRetry={breakdown.reload}>
                {() => <CollaboratorTable rows={sections?.rows ?? []} />}
              </Pending>
            </div>
          </ReportPanel>
        </div>
      )}
    </div>
  );
}

const GRID = "grid gap-4 sm:grid-cols-2 xl:grid-cols-4";

type ReportBodyProps = { state: GlobalReportState; onRetry: () => void };

function ReportBody({ state, onRetry }: ReportBodyProps) {
  if (state.status === "loading") {
    return (
      <div aria-busy="true" className={GRID}>
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-28 rounded-xl" />
        ))}
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div
        role="alert"
        className="rounded-xl border border-border bg-card p-6 text-center shadow-soft"
      >
        <p className="text-sm">
          Impossible de charger le rapport. Vérifiez votre connexion puis
          réessayez.
        </p>
        <Button variant="outline" className="mt-4" onClick={onRetry}>
          <RefreshCwIcon className="size-4" aria-hidden />
          Réessayer
        </Button>
      </div>
    );
  }

  if (state.report.kpis.length === 0) {
    return (
      <p className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground shadow-soft">
        Aucun indicateur disponible pour le moment.
      </p>
    );
  }

  return (
    <section aria-label="Indicateurs clés" className={GRID}>
      {state.report.kpis.map(({ key, ...kpi }) => (
        <KpiCard key={key} {...kpi} {...kpiHints(key, kpi.value)} />
      ))}
    </section>
  );
}
