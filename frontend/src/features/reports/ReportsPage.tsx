import { RefreshCwIcon } from "lucide-react";
import { useState } from "react";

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

import {
  useGlobalReport,
  type GlobalReportState,
} from "./hooks/use-global-report";
import { useReportTeams } from "./hooks/use-report-teams";
import { formatDay, PERIODS, periodRange, type PeriodKey } from "./period";

const SELF = "self";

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

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Rapports</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Du {formatDay(from)} au {formatDay(to)}, comparé à la période
            précédente.
          </p>
        </div>
        <SegmentedControl
          label="Période"
          value={period}
          options={PERIODS.map(({ key, label }) => ({ value: key, label }))}
          onChange={setPeriod}
        />
      </header>

      {teams.length > 0 && (
        <div className="mb-6 max-w-xs space-y-2">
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
        <KpiCard key={key} {...kpi} />
      ))}
    </section>
  );
}
