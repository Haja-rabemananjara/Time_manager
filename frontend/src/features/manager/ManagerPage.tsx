import { useQueryClient } from "@tanstack/react-query";
import {
  CalendarPlusIcon,
  ChevronDownIcon,
  RefreshCwIcon,
  UsersRoundIcon,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { KpiCard } from "@/components/shared/KpiCard";
import { ViewTabs } from "@/components/shared/ViewTabs";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useNow } from "@/features/auth/hooks/use-now";
import { getCurrentUser } from "@/features/auth/token-storage";
import { usePendingCorrections } from "@/features/corrections/hooks";
import { PendingCorrections } from "@/features/corrections/PendingCorrections";
import { formatMinutes } from "@/features/dashboard/format";
import { usePendingLeaves } from "@/features/leaves/hooks";
import { PendingLeaves } from "@/features/leaves/PendingLeaves";
import TeamsListPage from "@/features/teams/pages/TeamsListPage";
import {
  addDays,
  formatDay,
  formatTime,
  isWeekend,
  today as dayOf,
} from "@/lib/day";
import { cn } from "@/lib/utils";

import { AttentionList } from "./components/AttentionList";
import { DateRangeFilter } from "./components/DateRangeFilter";
import { MemberHours } from "./components/MemberHours";
import { PendingRequests } from "./components/PendingRequests";
import { TodayTimeline } from "./components/TodayTimeline";
import { UndeclaredDepartures } from "./components/UndeclaredDepartures";
import { YesterdayAnomalies } from "./components/YesterdayAnomalies";
import {
  managerKeys,
  useAbsences,
  useAlerts,
  HORIZON_DAYS,
  useManagedTeams,
  usePendingRemote,
  useSchedules,
  useTeamKpis,
  useTeamReport,
} from "./hooks";
import {
  minutesOf,
  pendingRemote,
  timelineRows,
  weekRange,
  type Range,
} from "./insights";

type QueryLike = {
  isPending: boolean;
  isError: boolean;
  refetch: () => unknown;
};

/** Shows a skeleton, an error with retry, or the content once every query is ready. */
function Loaded({
  queries,
  height = "h-40",
  children,
}: {
  queries: QueryLike[];
  height?: string;
  children: () => ReactNode;
}) {
  if (queries.some((query) => query.isError)) {
    return (
      <div role="alert" className="py-6 text-center">
        <p className="text-sm">Ces données n'ont pas pu être chargées.</p>
        <Button
          variant="outline"
          className="mt-3"
          onClick={() =>
            queries
              .filter((query) => query.isError)
              .forEach((query) => query.refetch())
          }
        >
          <RefreshCwIcon aria-hidden />
          Réessayer
        </Button>
      </div>
    );
  }
  if (queries.some((query) => query.isPending)) {
    return (
      <Skeleton aria-busy="true" className={cn("w-full rounded-lg", height)} />
    );
  }
  return <>{children()}</>;
}

function Panel({
  title,
  description,
  aside,
  className,
  collapsible,
  children,
}: {
  title: string;
  description?: string;
  aside?: ReactNode;
  className?: string;
  /** Closed at first: the reader opens what they need. */
  collapsible?: boolean;
  children: ReactNode;
}) {
  const card = "rounded-xl border border-border bg-card shadow-soft";
  const heading = (
    <div>
      <h2 className="text-base font-semibold">{title}</h2>
      {description && (
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      )}
    </div>
  );

  if (collapsible) {
    return (
      <details className={cn("group", card, className)}>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-xl p-5 sm:p-6 [&::-webkit-details-marker]:hidden">
          {heading}
          <ChevronDownIcon
            aria-hidden="true"
            className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="px-5 pb-5 sm:px-6 sm:pb-6">
          {aside && <div className="mb-4">{aside}</div>}
          {children}
        </div>
      </details>
    );
  }

  return (
    <section className={cn(card, "p-5 sm:p-6", className)}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        {heading}
        {aside}
      </div>
      {children}
    </section>
  );
}

/** The first names of a list, then how many are left unnamed. */
function peopleHint(names: string[], max = 3): string {
  if (names.length === 0) return "Personne";
  if (names.length <= max) return names.join(", ");
  const rest = names.length - max;
  return `${names.slice(0, max).join(", ")} et ${rest} autre${rest > 1 ? "s" : ""}`;
}

function TodayStat({
  label,
  value,
  total,
  hint,
  dot,
}: {
  label: string;
  value: number;
  total?: number;
  hint: string;
  dot: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-soft sm:p-5">
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <span aria-hidden className={cn("size-2 rounded-full", dot)} />
        {label}
      </p>
      <p className="mt-2 text-2xl font-semibold tabular-nums">
        {value}
        {total !== undefined && (
          <span className="text-sm font-normal text-muted-foreground">
            {" "}
            / {total}
          </span>
        )}
      </p>
      <p className="mt-1 truncate text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

/** What waits for an answer: "2 télétravail, 1 congé, 1 correction". */
function waitingHint(remote: number, leaves: number, corrections: number) {
  const parts = [
    remote > 0 && `${remote} télétravail`,
    leaves > 0 && `${leaves} congé${leaves > 1 ? "s" : ""}`,
    corrections > 0 && `${corrections} correction${corrections > 1 ? "s" : ""}`,
  ].filter(Boolean);
  return parts.join(", ") || "Rien en attente";
}

const hours = (value: number) => formatMinutes(Math.round(value * 60));

/** Team dashboard: today, pending requests and figures over a period (issue #75). */
function TeamDashboard() {
  const user = getCurrentUser();
  const now = useNow(60_000);
  const queryClient = useQueryClient();
  const todayKey = dayOf(now);
  const horizonKey = addDays(todayKey, HORIZON_DAYS);

  const [range, setRange] = useState<Range>(() => weekRange(dayOf(), -1));
  const [chosenTeam, setChosenTeam] = useState<string>();

  const teams = useManagedTeams(user);
  const team =
    teams.data?.find((item) => item.id === chosenTeam) ?? teams.data?.[0];

  const today = useTeamReport(team?.id, todayKey, todayKey);
  const report = useTeamReport(team?.id, range.from, range.to);
  const kpis = useTeamKpis(team?.id, range.from, range.to);
  const schedules = useSchedules(todayKey, horizonKey);
  const pending = usePendingRemote(todayKey, horizonKey);
  const leaves = usePendingLeaves();
  const corrections = usePendingCorrections("team");
  const upcoming = useAbsences(todayKey, horizonKey);
  const alerts = useAlerts(team?.id, range.from, range.to);

  const members = useMemo(
    () => today.data?.per_member.map((item) => item.user) ?? [],
    [today.data],
  );
  const memberIds = useMemo(
    () =>
      new Set([
        ...members.map((member) => member.id),
        ...(report.data?.per_member.map((item) => item.user.id) ?? []),
      ]),
    [members, report.data],
  );

  const rows = useMemo(
    () =>
      timelineRows(
        members,
        schedules.data ?? [],
        upcoming.data ?? [],
        todayKey,
      ),
    [members, schedules.data, upcoming.data, todayKey],
  );
  const requests = useMemo(
    // A manager declares their own remote days: no answer is expected from them.
    () =>
      pendingRemote(pending.data ?? [], memberIds).filter(
        (request) => request.user.id !== user?.user_id,
      ),
    [pending.data, memberIds, user?.user_id],
  );
  const hoursRows = report.data?.per_member ?? [];
  const points = useMemo(() => alerts.data?.alerts ?? [], [alerts.data]);
  const flagged = useMemo(
    () => new Set(points.map((alert) => alert.user.id)),
    [points],
  );

  const longDate = formatDay(todayKey, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  if (teams.isPending) {
    return (
      <div className="mx-auto max-w-6xl space-y-4" aria-busy="true">
        <h1 className="text-2xl font-bold tracking-tight">Mon équipe</h1>
        <Skeleton className="h-16 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  if (teams.isError) {
    return (
      <div className="mx-auto max-w-6xl space-y-6">
        <h1 className="text-2xl font-bold tracking-tight">Mon équipe</h1>
        <div
          role="alert"
          className="rounded-xl border border-border bg-card p-10 text-center shadow-soft"
        >
          <p className="font-medium">Vos équipes n'ont pas pu être chargées.</p>
          <Button
            variant="outline"
            className="mt-4"
            onClick={() => teams.refetch()}
          >
            <RefreshCwIcon aria-hidden />
            Réessayer
          </Button>
        </div>
      </div>
    );
  }

  if (!team) {
    return (
      <div className="mx-auto max-w-6xl rounded-xl border border-border bg-card p-10 text-center shadow-soft">
        <span className="mx-auto flex size-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <UsersRoundIcon className="size-5" aria-hidden />
        </span>
        <h1 className="mt-4 text-lg font-semibold">
          Vous ne gérez encore aucune équipe
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
          Un administrateur doit vous attribuer une équipe. Vous suivrez ensuite
          ici ses présences, ses heures et ses demandes.
        </p>
      </div>
    );
  }

  const weekend = isWeekend(todayKey);
  const leaveCount = leaves.data?.length ?? 0;
  const correctionCount = corrections.data?.length ?? 0;
  const planned = rows.filter(
    (row) => row.tone === "office" || row.tone === "remote",
  );
  const onSite = rows.filter((row) => row.tone === "office");
  const remote = rows.filter((row) => row.tone === "remote");
  const absent = rows.filter((row) => row.tone === "absent");
  const todayQueries = [today, schedules, upcoming];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Mon équipe</h1>
          <p className="mt-1 text-sm text-muted-foreground first-letter:uppercase">
            {longDate} · {team.name}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {teams.data.length > 1 && (
            <Select value={team.id} onValueChange={setChosenTeam}>
              <SelectTrigger aria-label="Équipe" className="w-48 bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {teams.data.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button variant="outline" asChild>
            <Link to="/rapports">Voir les rapports</Link>
          </Button>
          <Button asChild>
            <Link to="/planning">
              <CalendarPlusIcon aria-hidden />
              Planifier la semaine
            </Link>
          </Button>
        </div>
      </header>

      <Loaded queries={[...todayQueries, pending]} height="h-28">
        {() => (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <TodayStat
              label="Prévus aujourd'hui"
              value={planned.length}
              total={rows.length}
              hint={weekend ? "Week-end" : `Dont ${onSite.length} sur site`}
              dot="bg-success"
            />
            <TodayStat
              label="En télétravail"
              value={remote.length}
              hint={peopleHint(remote.map((row) => row.name))}
              dot="bg-info"
            />
            <TodayStat
              label="Absents"
              value={absent.length}
              hint={absent.length ? "Congés et absences" : "Personne"}
              dot="bg-muted-foreground"
            />
            <TodayStat
              label="Demandes à valider"
              value={requests.length + leaveCount + correctionCount}
              hint={waitingHint(requests.length, leaveCount, correctionCount)}
              dot="bg-primary"
            />
          </div>
        )}
      </Loaded>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel
          collapsible
          title="Aujourd'hui"
          description="Planning prévu de l'équipe pour aujourd'hui."
        >
          <Loaded queries={todayQueries}>
            {() =>
              weekend ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Pas de journée travaillée aujourd'hui.
                </p>
              ) : rows.length ? (
                <TodayTimeline
                  rows={rows}
                  nowMinutes={minutesOf(formatTime(now))}
                />
              ) : (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Aucun membre dans cette équipe aujourd'hui.
                </p>
              )
            }
          </Loaded>
        </Panel>
        <Panel
          collapsible
          title="Télétravail à valider"
          description="Jours de télétravail en attente. Une fois donnée, votre réponse ne peut plus être changée."
        >
          <Loaded queries={[today, pending]}>
            {() => <PendingRequests requests={requests} />}
          </Loaded>
        </Panel>
      </div>

      <Panel
        title="Demandes de congé"
        description="Une fois acceptées, elles deviennent des absences dans le planning."
      >
        <PendingLeaves />
      </Panel>

      <Panel title="Anomalies d'hier">
        <YesterdayAnomalies teamId={team.id} />
      </Panel>

      <Panel
        title="Départs oubliés"
        description="La personne déclare son heure de départ, puis sa demande arrive dans « Pointages à corriger »."
      >
        <UndeclaredDepartures teamId={team.id} />
      </Panel>

      <Panel
        title="Pointages à corriger"
        description="Les demandes de l'équipe : départs déclarés, heures à corriger et journées non pointées."
      >
        <PendingCorrections />
      </Panel>

      <section aria-labelledby="period-title" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="period-title" className="text-base font-semibold">
              Sur la période
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Indicateurs, moyennes et heures de l'équipe, comparés à la période
              précédente.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <DateRangeFilter
              value={range}
              today={todayKey}
              onChange={setRange}
            />
            <Button
              variant="ghost"
              size="icon"
              aria-label="Actualiser les chiffres"
              onClick={() =>
                queryClient.invalidateQueries({ queryKey: managerKeys.all })
              }
            >
              <RefreshCwIcon aria-hidden />
            </Button>
          </div>
        </div>

        <Loaded queries={[kpis]} height="h-28">
          {() => (
            <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
              {kpis.data?.kpis.map(({ key, ...kpi }) => (
                <KpiCard key={key} {...kpi} />
              ))}
            </div>
          )}
        </Loaded>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Panel
            collapsible
            title="Heures par collaborateur"
            description="Le trait vertical marque les heures dues au contrat."
            aside={
              report.data &&
              hoursRows.length > 0 && (
                <dl className="flex gap-4 text-sm tabular-nums">
                  <div>
                    <dt className="text-xs text-muted-foreground">Total</dt>
                    <dd className="font-medium">
                      {hours(
                        hoursRows.reduce(
                          (sum, row) => sum + row.total_hours,
                          0,
                        ),
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">
                      Moyenne / jour
                    </dt>
                    <dd className="font-medium">
                      {hours(report.data.daily_avg)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">
                      Moyenne / semaine
                    </dt>
                    <dd className="font-medium">
                      {hours(report.data.weekly_avg)}
                    </dd>
                  </div>
                </dl>
              )
            }
          >
            <Loaded queries={[report, alerts]}>
              {() =>
                hoursRows.length ? (
                  <MemberHours rows={hoursRows} flagged={flagged} />
                ) : (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    Aucun membre sur cette période.
                  </p>
                )
              }
            </Loaded>
          </Panel>
          <Panel collapsible title="Points d'attention">
            <Loaded queries={[alerts]}>
              {() => <AttentionList alerts={points} />}
            </Loaded>
          </Panel>
        </div>
      </section>
    </div>
  );
}

const VIEWS = [
  { key: "dashboard", label: "Tableau de bord" },
  { key: "gestion", label: "Gestion de l'équipe" },
] as const;

/** "Mon équipe": the team dashboard and the management of the manager's teams. */
export function ManagerPage() {
  const [params] = useSearchParams();
  const view = params.get("vue") === "gestion" ? "gestion" : "dashboard";

  return (
    <div className="space-y-6">
      <div className="mx-auto max-w-6xl">
        <ViewTabs
          label="Vues de mon équipe"
          value={view}
          tabs={VIEWS.map((item) => ({
            value: item.key,
            label: item.label,
            search: item.key === "gestion" ? "?vue=gestion" : "",
          }))}
        />
      </div>
      {view === "gestion" ? (
        <TeamsListPage title="Mon équipe" breadcrumb="Gestion de l'équipe" />
      ) : (
        <TeamDashboard />
      )}
    </div>
  );
}
