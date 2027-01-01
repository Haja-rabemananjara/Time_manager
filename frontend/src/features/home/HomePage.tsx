import {
  AlarmClockIcon,
  CalendarClockIcon,
  GaugeIcon,
  RefreshCwIcon,
  TimerIcon,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe } from "@/features/account/hooks/use-me";
import { useNow } from "@/features/auth/hooks/use-now";
import { AdminCorrections } from "@/features/corrections/AdminCorrections";
import { ForgottenDepartureNotice } from "@/features/corrections/ForgottenDepartureNotice";
import { ClockCard } from "@/features/dashboard/components/ClockCard";
import { DayCourseCard } from "@/features/dashboard/components/DayCourseCard";
import { RecentHistory } from "@/features/dashboard/components/RecentHistory";
import { StatTile } from "@/features/dashboard/components/StatTile";
import { WeekHoursChart } from "@/features/dashboard/components/WeekHoursChart";
import { formatMinutes } from "@/features/dashboard/format";
import { AdminLeaves } from "@/features/leaves/AdminLeaves";
import { formatDay, isoWeek, minutesOfDay, today as dayOf } from "@/lib/day";
import { useClock, type OpenClock } from "../dashboard/hooks/use-clock";
import { punchMessage } from "../dashboard/punch";
import { useDashboard } from "../dashboard/hooks/use-dashboard";
import { useDayCourse } from "../dashboard/hooks/use-day-course";

const NO_VALUE = "--";

const percent = (value: number | null) =>
  value === null ? NO_VALUE : `${value.toLocaleString("fr-FR")} %`;

const wave = (index: number) => ({ animationDelay: `${index * 0.15}s` });

/** Clock card while its state is fetched: labels stay, only the values are grey. */
function ClockCardSkeleton() {
  return (
    <section
      aria-label="Pointage du jour"
      aria-busy="true"
      className="rounded-xl border border-border bg-card p-6 shadow-soft"
    >
      <span className="sr-only" role="status">
        Chargement du pointage…
      </span>
      <div
        aria-hidden
        className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="space-y-3">
          <Skeleton className="h-10 w-32" style={wave(0)} />
          <Skeleton className="h-4 w-56" style={wave(1)} />
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Skeleton className="h-9 w-full sm:w-40" style={wave(2)} />
          <Skeleton className="h-10 w-full sm:w-52" style={wave(3)} />
        </div>
      </div>
      <dl className="mt-6 grid grid-cols-3 gap-4 border-t border-border pt-5 text-sm">
        {["Arrivée", "Mode", "Aujourd'hui"].map((label, index) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="mt-1">
              <Skeleton
                aria-hidden
                className="h-5 w-20"
                style={wave(index + 4)}
              />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Employee dashboard: today's clock, key figures, the week and recent history. */
export function HomePage() {
  const now = useNow(10_000);
  const { state } = useMe();
  const today = dayOf(now);
  const data = useDashboard(today);
  const { figures } = data;
  const course = useDayCourse(today, now);

  const hour = minutesOfDay(now) / 60;
  const greeting = hour >= 18 || hour < 5 ? "Bonsoir" : "Bonjour";
  const firstName = state.status === "ready" ? state.me.first_name : "";
  const date = formatDay(today, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const week = isoWeek(today);
  const { state: clockState, pending, clockIn, clockOut } = useClock();
  const openClock = clockState.status === "ready" ? clockState.openClock : null;

  function punch(action: Promise<OpenClock>) {
    action
      .then((clock) => {
        toast.success(punchMessage(clock));
        data.reload();
      })
      .catch(() =>
        toast.error("Le pointage n'a pas pu être enregistré. Réessayez."),
      );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          {state.status === "loading" && (
            <span className="sr-only" role="status">
              Chargement du profil…
            </span>
          )}
          <h1
            aria-busy={state.status === "loading"}
            className="flex items-center gap-2 text-2xl font-bold tracking-tight"
          >
            {state.status === "loading" ? (
              <>
                {greeting},
                <Skeleton aria-hidden className="h-7 w-28" style={wave(0)} />
              </>
            ) : firstName ? (
              `${greeting}, ${firstName}`
            ) : (
              greeting
            )}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground first-letter:uppercase">
            {date} · Semaine {week}
          </p>
        </div>
        {course === undefined ? (
          <div aria-hidden className="aspect-[424/182] w-full max-w-xs" />
        ) : (
          course && <DayCourseCard course={course} />
        )}
      </header>

      <ForgottenDepartureNotice now={now} />

      {clockState.status === "loading" ? (
        <ClockCardSkeleton />
      ) : (
        <ClockCard
          now={now}
          clockedInAt={openClock?.clock_in ?? null}
          todayMinutes={data.todayMinutes}
          sessionMode={openClock?.work_mode ?? null}
          pending={pending}
          unavailable={clockState.status !== "ready"}
          onClockIn={(workMode) => punch(clockIn(workMode))}
          onClockOut={() => punch(clockOut())}
        />
      )}

      <AdminLeaves />

      <AdminCorrections />

      {data.failed ? (
        <div
          role="alert"
          className="rounded-xl border border-border bg-card p-6 text-center shadow-soft"
        >
          <p className="text-sm">
            Vos statistiques n'ont pas pu être chargées.
          </p>
          <Button variant="outline" className="mt-4" onClick={data.reload}>
            <RefreshCwIcon aria-hidden />
            Réessayer
          </Button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <StatTile
              label="Heures cette semaine"
              value={
                data.weekMinutes === undefined
                  ? undefined
                  : formatMinutes(data.weekMinutes)
              }
              hint="Pointages terminés"
              icon={TimerIcon}
            />
            <StatTile
              label="Ponctualité"
              value={figures && percent(figures.punctualityRate)}
              hint="Arrivées à l'heure ce mois"
              icon={GaugeIcon}
            />
            <StatTile
              label="Retards"
              value={figures && String(figures.lateCount)}
              hint="Ce mois"
              icon={AlarmClockIcon}
            />
            <StatTile
              label="Heures supplémentaires"
              value={
                figures &&
                (figures.overtimeMinutes === null
                  ? NO_VALUE
                  : formatMinutes(figures.overtimeMinutes))
              }
              hint="Ce mois, au-delà du contrat"
              icon={CalendarClockIcon}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-5">
            <section className="rounded-xl border border-border bg-card p-6 shadow-soft lg:col-span-3">
              <h2 className="text-base font-semibold">Mes heures</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Semaine {week}, du lundi au vendredi
              </p>
              <div className="mt-6">
                {data.week ? (
                  <WeekHoursChart week={data.week} now={now} />
                ) : (
                  <Skeleton aria-busy="true" className="h-44 w-full" />
                )}
              </div>
            </section>

            <section className="rounded-xl border border-border bg-card p-6 shadow-soft lg:col-span-2">
              <h2 className="text-base font-semibold">Historique récent</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Vos pointages des sept derniers jours
              </p>
              <div className="mt-2">
                {data.history ? (
                  <RecentHistory events={data.history} now={now} />
                ) : (
                  <Skeleton aria-busy="true" className="h-44 w-full" />
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
