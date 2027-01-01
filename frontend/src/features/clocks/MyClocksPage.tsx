import { useQueryClient } from "@tanstack/react-query";
import {
  CalendarCheckIcon,
  HouseIcon,
  PlusIcon,
  RefreshCwIcon,
  TimerIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useNow } from "@/features/auth/hooks/use-now";
import { CorrectionDialog } from "@/features/corrections/CorrectionDialog";
import { usePendingCorrections } from "@/features/corrections/hooks";
import { ClockCard } from "@/features/dashboard/components/ClockCard";
import { StatTile } from "@/features/dashboard/components/StatTile";
import { formatMinutes } from "@/features/dashboard/format";
import { useClock, type OpenClock } from "@/features/dashboard/hooks/use-clock";
import { punchMessage } from "@/features/dashboard/punch";
import { DateRangeFilter } from "@/features/manager/components/DateRangeFilter";
import { monthRange, type Range } from "@/features/manager/insights";
import { ArrivalsChart } from "@/features/reports/components/ArrivalsChart";
import { ReportPanel } from "@/features/reports/components/ReportPanel";
import { TimesheetPanel } from "@/features/reports/components/TimesheetPanel";
import { WeeklyHoursChart } from "@/features/reports/components/WeeklyHoursChart";
import { useArrivals } from "@/features/reports/hooks/use-arrivals";
import { useGlobalReport } from "@/features/reports/hooks/use-global-report";
import { formatDay } from "@/features/reports/period";
import { ReportBody } from "@/features/reports/ReportsPage";
import { formatInstant, formatTime, today as dayOf } from "@/lib/day";

import { clockRows, clockStats, weeklyHours, type ClockRow } from "./analysis";
import { ClockHistoryTable } from "./components/ClockHistoryTable";
import { clockKeys, useMyClocks, useMySummary } from "./hooks";

const minutes = (hours: number) => Math.round(hours * 60);

/** Clock in and out, then the detailed analysis of a chosen period. */
export function MyClocksPage() {
  const now = useNow(10_000);
  const today = dayOf(now);
  const [range, setRange] = useState<Range>(() => monthRange(dayOf()));

  const queryClient = useQueryClient();
  const { state: clockState, pending, clockIn, clockOut } = useClock();
  const openClock = clockState.status === "ready" ? clockState.openClock : null;
  const todaySummary = useMySummary({ from: today, to: today });

  const { state: report, reload } = useGlobalReport(range.from, range.to);
  const arrivals = useArrivals(range.from, range.to, undefined, true);
  const history = useMyClocks(range);
  const summary = useMySummary(range);
  const corrections = usePendingCorrections("mine");
  const [correcting, setCorrecting] = useState<ClockRow | "new" | null>(null);
  const added = (corrections.data ?? []).filter((c) => !c.original_clock);
  const waiting = new Set(
    (corrections.data ?? []).flatMap((c) =>
      c.original_clock ? [c.original_clock] : [],
    ),
  );

  function punch(action: Promise<OpenClock>) {
    action
      .then((clock) => {
        toast.success(punchMessage(clock));
        reload();
        return queryClient.invalidateQueries({ queryKey: clockKeys.all });
      })
      .catch(() =>
        toast.error("Le pointage n'a pas pu être enregistré. Réessayez."),
      );
  }

  const stats =
    summary.data && history.data
      ? clockStats(summary.data, history.data)
      : null;
  const failed = summary.isError || history.isError;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Mes pointages</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Du {formatDay(range.from)} au {formatDay(range.to)}
          </p>
        </div>
        <DateRangeFilter value={range} today={today} onChange={setRange} />
      </header>

      <ClockCard
        now={now}
        clockedInAt={openClock?.clock_in ?? null}
        todayMinutes={minutes(todaySummary.data?.total_hours ?? 0)}
        sessionMode={openClock?.work_mode ?? null}
        pending={pending}
        unavailable={clockState.status !== "ready"}
        onClockIn={(workMode) => punch(clockIn(workMode))}
        onClockOut={() => punch(clockOut())}
      />

      {failed && (
        <div
          role="alert"
          className="rounded-xl border border-border bg-card p-6 text-center shadow-soft"
        >
          <p className="text-sm">Vos pointages n'ont pas pu être chargés.</p>
          <Button
            variant="outline"
            className="mt-4"
            onClick={() =>
              queryClient.invalidateQueries({ queryKey: clockKeys.all })
            }
          >
            <RefreshCwIcon aria-hidden />
            Réessayer
          </Button>
        </div>
      )}

      {!failed && !stats && (
        <Skeleton aria-busy="true" className="h-28 w-full rounded-xl" />
      )}

      {stats && (
        <section
          aria-label="Résumé de la période"
          className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4"
        >
          <StatTile
            label="Heures travaillées"
            value={formatMinutes(minutes(stats.hours))}
            hint={`${stats.days} jour${stats.days > 1 ? "s" : ""} pointé${stats.days > 1 ? "s" : ""}`}
            icon={TimerIcon}
          />
          <StatTile
            label="Moyenne par jour"
            value={formatMinutes(minutes(stats.dailyAverage))}
            icon={CalendarCheckIcon}
          />
          <StatTile
            label="Télétravail"
            value={`${stats.remoteDays} j`}
            icon={HouseIcon}
          />
          <StatTile
            label="À régulariser"
            value={String(stats.toFix)}
            hint="Pointages sans départ"
            icon={TriangleAlertIcon}
          />
        </section>
      )}

      <ReportBody state={report} onRetry={reload} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ReportPanel
          title="Heures par semaine"
          description="Pointages terminés de la période"
        >
          {summary.data ? (
            <WeeklyHoursChart weeks={weeklyHours(summary.data.days)} />
          ) : (
            <Skeleton aria-busy="true" className="h-40 w-full rounded-lg" />
          )}
        </ReportPanel>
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
      </div>

      <ReportPanel
        title="Détail des pointages"
        aside={
          <Button
            variant="outline"
            size="sm"
            onClick={() => setCorrecting("new")}
          >
            <PlusIcon aria-hidden />
            Ajouter un pointage oublié
          </Button>
        }
      >
        {added.length > 0 && (
          <ul className="mb-4 space-y-1 text-sm text-muted-foreground">
            {added.map((request) => (
              <li key={request.id}>
                Ajout en attente de validation :{" "}
                {formatInstant(request.proposed_clock_in, {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                })}
                , {formatTime(request.proposed_clock_in)} –{" "}
                {formatTime(request.proposed_clock_out)}
              </li>
            ))}
          </ul>
        )}
        {history.data ? (
          <ClockHistoryTable
            rows={clockRows(history.data)}
            pending={waiting}
            onCorrect={setCorrecting}
          />
        ) : (
          <Skeleton aria-busy="true" className="h-40 w-full rounded-lg" />
        )}
      </ReportPanel>

      <TimesheetPanel />

      {correcting && (
        <CorrectionDialog
          clock={correcting === "new" ? null : correcting}
          onClose={() => setCorrecting(null)}
        />
      )}
    </div>
  );
}
