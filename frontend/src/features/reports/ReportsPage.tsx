import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  FileTextIcon,
  RefreshCwIcon,
} from "lucide-react";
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
import { addMonths, today as currentDay } from "@/lib/day";
import { cn } from "@/lib/utils";

import { downloadExport, type ExportFormat } from "./api";
import {
  useGlobalReport,
  type GlobalReportState,
} from "./hooks/use-global-report";
import {
  absenceReasons,
  collaboratorRows,
  directionCompletion,
  members,
  overtimeLeaders,
  sitePresence,
  timeSplit,
  weeklyTotals,
} from "./breakdown";
import { AbsenceReasons } from "./components/AbsenceReasons";
import { ComparisonPanel, type ViewKey } from "./components/ComparisonPanel";
import { useComparedWeeks } from "./hooks/use-compared-weeks";
import { useKpiHistory } from "./hooks/use-kpi-history";
import { ArrivalsChart } from "./components/ArrivalsChart";
import { useArrivals } from "./hooks/use-arrivals";
import { CollaboratorTable } from "./components/CollaboratorTable";
import { OvertimeLeaders } from "./components/OvertimeLeaders";
import { SitePresenceHeatmap } from "./components/SitePresenceHeatmap";
import { TeamCompletionChart } from "./components/TeamCompletionChart";
import { TeamComparisonPanel } from "./components/TeamComparisonPanel";
import { POLE_LABELS } from "@/features/users/types";
import { teamLabel } from "@/lib/team-label";
import { ReportPanel } from "./components/ReportPanel";
import { ScrollBox } from "./components/ScrollBox";
import { TeamTrendsPanel } from "./components/TeamTrendsPanel";
import { TimesheetPanel } from "./components/TimesheetPanel";
import { TimeSplitChart } from "./components/TimeSplitChart";
import { WeeklyHoursChart } from "./components/WeeklyHoursChart";
import { kpiHints } from "./kpiConfig";
import { useReportTeams } from "./hooks/use-report-teams";
import {
  useTeamBreakdown,
  type BreakdownState,
} from "./hooks/use-team-breakdown";
import {
  COMPARES,
  formatDay,
  PAST_CHOICES,
  PERIODS,
  periodLabel,
  periodRange,
  type CompareKey,
  type PeriodKey,
} from "./period";

const SELF = "self";
/** The five directions of the subject, in its order. */
const POLE_ORDER = Object.keys(POLE_LABELS);
const ALL = "all";

/** Only the report is printed: no menu, top bar nor buttons. */
const PRINT_STYLE = `@media print {
  body * { visibility: hidden; }
  #report-print, #report-print * { visibility: visible; }
  #report-print { position: absolute; inset: 0 auto auto 0; width: 100%; }
}`;

/** Single-choice list to filter the team sections. */
function TeamFilter({
  value,
  options,
  onChange,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="w-full sm:w-60 print:hidden">
      <Label htmlFor="report-team-filter" className="sr-only">
        Filtrer par équipe
      </Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id="report-team-filter" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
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
  const managedTeams = useReportTeams(user);
  const teams = managedTeams ?? [];
  const [period, setPeriod] = useState<PeriodKey>("month");
  // 0 is the current period, 1 the one before, and so on.
  const [offset, setOffset] = useState(0);
  const [compare, setCompare] = useState<CompareKey>("previous");
  const [compareView, setCompareView] = useState<ViewKey>("kpis");
  // Custom comparison, as an offset like `offset`; null means the period just before.
  const [compareOffset, setCompareOffset] = useState<number | null>(null);
  // Managers and admins land on their first team, as in the mockup.
  const [chosenTarget, setTarget] = useState<string | null>(null);
  const target =
    chosenTarget ?? (teams.length > 0 ? `team:${teams[0].id}` : SELF);

  const today = currentDay();
  const { from, to } = periodRange(period, today, offset);
  const customOffset = compareOffset ?? offset + 1;
  const compareRange =
    compare === "custom" ? periodRange(period, today, customOffset) : undefined;
  const comparison = compareRange
    ? {
        short: periodLabel(period, compareRange.from),
        long: periodLabel(period, compareRange.from),
      }
    : { short: COMPARES[compare].short, long: COMPARES[compare].long };
  // Waits for the teams: asking for the user's own report first is wasted.
  const { state, reload } = useGlobalReport(
    from,
    to,
    target === SELF ? undefined : target,
    managedTeams !== null,
    compare,
    compareRange,
  );
  const [teamFilter, setTeamFilter] = useState(ALL);
  // Closed at each visit: names only appear when someone asks for them.
  const [showPeople, setShowPeople] = useState(false);
  const trendTeam =
    teams.find((team) => target === `team:${team.id}`) ?? teams[0];
  const breakdown = useTeamBreakdown(teams, from, to);
  const arrivals = useArrivals(
    from,
    to,
    target === SELF ? undefined : target,
    teams.length > 0,
  );

  const sections = useMemo(() => {
    if (breakdown.state.status !== "ready") return null;
    const data = breakdown.state.data;
    const allRows = collaboratorRows(data, { from, to });
    const rows =
      teamFilter === ALL
        ? allRows
        : allRows.filter((row) => row.teamId === teamFilter);
    const ids = teamFilter === ALL ? null : new Set(rows.map((row) => row.id));
    const absences = ids
      ? data.absences.filter((absence) => ids.has(absence.user.id))
      : data.absences;
    return {
      ids,
      rows,
      people: new Set(allRows.map((row) => row.id)).size,
      reasons: absenceReasons(absences, { from, to }),
      overtime: overtimeLeaders(rows),
      weeks: weeklyTotals(
        members(data),
        ids,
        { from, to },
        today,
        data.contracts,
        data.reports[0]?.holidays,
      ),
      completion: directionCompletion(data, rows, POLE_ORDER),
      presence: sitePresence(data, ids, POLE_ORDER),
      split: timeSplit(members(data), data.absences, ids, { from, to }),
    };
  }, [breakdown.state, teamFilter, from, to, today]);

  // Twelve months ending with the period shown, for the "Par mois" view.
  const historyFrom = addMonths(to, -11);
  const history = useKpiHistory(
    historyFrom,
    to,
    target === SELF ? undefined : target,
    compareView === "months" && managedTeams !== null,
  );
  const comparedRange =
    state.status === "ready"
      ? { from: state.report.compare_from, to: state.report.compare_to }
      : null;
  const comparedMembers = useComparedWeeks(
    teams.map((team) => team.id),
    comparedRange,
    compareView === "weeks",
  );
  const comparedWeeks =
    comparedMembers.status !== "ready"
      ? comparedMembers
      : comparedRange
        ? {
            status: "ready" as const,
            weeks: weeklyTotals(
              comparedMembers.members,
              sections?.ids ?? null,
              comparedRange,
              today,
            ),
          }
        : { status: "loading" as const };

  const [exporting, setExporting] = useState<ExportFormat | null>(null);
  const [exportFailed, setExportFailed] = useState(false);

  async function exportReport(format: ExportFormat) {
    setExporting(format);
    setExportFailed(false);
    try {
      await downloadExport(
        format,
        from,
        to,
        target === SELF ? undefined : target,
      );
    } catch {
      setExportFailed(true);
    } finally {
      setExporting(null);
    }
  }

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
            Du {formatDay(from)} au {formatDay(to)} · comparé à{" "}
            {comparison.long}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {teams.length > 0 && (
            <>
              <Button
                variant="outline"
                disabled={exporting !== null}
                aria-busy={exporting === "csv"}
                onClick={() => exportReport("csv")}
              >
                <DownloadIcon aria-hidden />
                Exporter en CSV
              </Button>
              <Button
                disabled={exporting !== null}
                aria-busy={exporting === "pdf"}
                onClick={() => exportReport("pdf")}
              >
                <FileTextIcon aria-hidden />
                Télécharger le PDF
              </Button>
              {exportFailed && (
                <p role="alert" className="w-full text-sm text-danger">
                  Le fichier n'a pas pu être téléchargé. Réessayez.
                </p>
              )}
            </>
          )}
        </div>
      </header>

      <div className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3 shadow-soft print:hidden">
        {teams.length > 0 && (
          <div className="w-full sm:w-60">
            <Label htmlFor="report-target" className="sr-only">
              Périmètre
            </Label>
            <Select value={target} onValueChange={setTarget}>
              <SelectTrigger id="report-target" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SELF}>Mes indicateurs</SelectItem>
                {teams.map((team) => (
                  <SelectItem key={team.id} value={`team:${team.id}`}>
                    {teamLabel(team.name)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <SegmentedControl
          label="Période"
          value={period}
          options={PERIODS.map(({ key, label }) => ({ value: key, label }))}
          onChange={(value) => {
            setPeriod(value);
            setOffset(0);
            setCompareOffset(null);
          }}
        />
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Remonter d'une période"
            onClick={() => setOffset((value) => value + 1)}
          >
            <ChevronLeftIcon aria-hidden />
          </Button>
          <p
            aria-live="polite"
            className="min-w-32 text-center text-sm font-medium"
          >
            {periodLabel(period, from)}
          </p>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Avancer d'une période"
            disabled={offset === 0}
            onClick={() => setOffset((value) => value - 1)}
          >
            <ChevronRightIcon aria-hidden />
          </Button>
        </div>
        <SegmentedControl
          label="Comparer à"
          value={compare}
          options={(Object.keys(COMPARES) as CompareKey[]).map((key) => ({
            value: key,
            label: COMPARES[key].option,
          }))}
          onChange={setCompare}
        />
        {compare === "custom" && (
          <div className="w-full sm:w-52">
            <Label htmlFor="report-compare-period" className="sr-only">
              Période de comparaison
            </Label>
            <Select
              value={String(customOffset)}
              onValueChange={(value) => setCompareOffset(Number(value))}
            >
              <SelectTrigger id="report-compare-period" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: PAST_CHOICES[period] }, (_, index) => {
                  const past = index + 1;
                  return (
                    <SelectItem
                      key={past}
                      value={String(past)}
                      disabled={past === offset}
                    >
                      {periodLabel(
                        period,
                        periodRange(period, today, past).from,
                      )}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>
        )}
        {sections && (
          <p className="text-sm text-muted-foreground sm:ml-auto">
            {sections.people} collaborateur{sections.people > 1 ? "s" : ""} ·{" "}
            {teams.length} équipe{teams.length > 1 ? "s" : ""}
          </p>
        )}
      </div>

      <ReportBody state={state} onRetry={reload} comparison={comparison} />

      {state.status === "ready" && state.report.kpis.length > 0 && (
        <div className="mt-6">
          <ComparisonPanel
            kpis={state.report.kpis}
            currentLabel={periodLabel(period, from)}
            comparedLabel={comparison.short}
            comparedPhrase={comparison.long}
            weeks={
              teams.length > 0
                ? {
                    current: sections?.weeks ?? [],
                    compared: sections
                      ? comparedWeeks
                      : { status: "loading" as const },
                  }
                : undefined
            }
            history={history}
            view={compareView}
            onViewChange={setCompareView}
          />
        </div>
      )}

      {teams.length > 0 && (
        <div className="mt-6 space-y-4">
          <TeamTrendsPanel key={trendTeam.id} team={trendTeam} to={to} />
          <TeamComparisonPanel from={from} to={to} />
          <div className="flex justify-end">
            <TeamFilter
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
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <ReportPanel
              title="Heures réalisées par semaine"
              description={`${filterLabel} · réalisé et prévu par les contrats`}
            >
              <Pending state={breakdown.state} onRetry={breakdown.reload}>
                {() => <WeeklyHoursChart weeks={sections?.weeks ?? []} />}
              </Pending>
            </ReportPanel>
            <ReportPanel
              title="Répartition du temps"
              description={`Jours planifiés · ${filterLabel}`}
            >
              <Pending state={breakdown.state} onRetry={breakdown.reload}>
                {() => <TimeSplitChart split={sections?.split ?? null} />}
              </Pending>
            </ReportPanel>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ReportPanel
              title="Taux de réalisation par direction"
              description={`${filterLabel} · heures travaillées sur heures prévues`}
            >
              <Pending state={breakdown.state} onRetry={breakdown.reload}>
                {() => (
                  <TeamCompletionChart teams={sections?.completion ?? []} />
                )}
              </Pending>
            </ReportPanel>
            <ReportPanel
              title="Présence sur site par jour"
              description="Par direction · part du temps planifié passé sur site"
            >
              <Pending state={breakdown.state} onRetry={breakdown.reload}>
                {() => <SitePresenceHeatmap teams={sections?.presence ?? []} />}
              </Pending>
            </ReportPanel>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ReportPanel
              title="Heures d'arrivée"
              description="Écart à l'heure prévue · par tranches de 5 min"
            >
              {arrivals.status === "ready" ? (
                <ArrivalsChart report={arrivals.report} />
              ) : arrivals.status === "error" ? (
                <p role="alert" className="py-10 text-center text-sm">
                  Ces données n'ont pas pu être chargées.
                </p>
              ) : (
                <Skeleton aria-busy="true" className="h-40 w-full rounded-lg" />
              )}
            </ReportPanel>
            <ReportPanel
              title="Absences par motif"
              description={`${filterLabel} · jours ouvrés sur la période`}
            >
              <Pending state={breakdown.state} onRetry={breakdown.reload}>
                {() => <AbsenceReasons reasons={sections?.reasons ?? []} />}
              </Pending>
            </ReportPanel>
          </div>

          <div className="print:hidden">
            <Button
              variant="outline"
              aria-expanded={showPeople}
              onClick={() => setShowPeople((open) => !open)}
            >
              <ChevronDownIcon
                aria-hidden
                className={cn(showPeople && "rotate-180")}
              />
              {showPeople
                ? "Masquer le détail par collaborateur"
                : "Afficher le détail par collaborateur"}
            </Button>
            <p className="mt-2 text-sm text-muted-foreground">
              À ouvrir pour une vérification précise. Le suivi courant se fait
              sur les tendances de l'équipe.
            </p>
          </div>

          {showPeople && (
            <>
              <ReportPanel
                title="Heures sup. par collaborateur"
                description="Les plus concernés, au-delà du contrat"
              >
                <Pending state={breakdown.state} onRetry={breakdown.reload}>
                  {() => <OvertimeLeaders people={sections?.overtime ?? []} />}
                </Pending>
              </ReportPanel>
              {sections && <TimesheetPanel people={sections.rows} />}
              <ReportPanel
                title="Détail par collaborateur"
                description={filterLabel}
              >
                <Pending state={breakdown.state} onRetry={breakdown.reload}>
                  {() => (
                    <ScrollBox label="Liste des collaborateurs">
                      <CollaboratorTable rows={sections?.rows ?? []} />
                    </ScrollBox>
                  )}
                </Pending>
              </ReportPanel>
            </>
          )}
        </div>
      )}
    </div>
  );
}

const GRID = "grid gap-4 sm:grid-cols-2 xl:grid-cols-4";

type ReportBodyProps = {
  state: GlobalReportState;
  onRetry: () => void;
  /** Labels of the compared period; left out, only the trend is shown. */
  comparison?: { short: string; long: string };
};

export function ReportBody({ state, onRetry, comparison }: ReportBodyProps) {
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
      {state.report.kpis.map(({ key, previous, ...kpi }) => (
        <KpiCard
          key={key}
          {...kpi}
          comparison={comparison && { ...comparison, value: previous }}
          {...kpiHints(key, kpi.value)}
          gauge={
            kpi.unit === "%" && kpi.value !== null ? kpi.value / 100 : undefined
          }
        />
      ))}
    </section>
  );
}
