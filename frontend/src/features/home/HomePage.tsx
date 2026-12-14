import {
  AlarmClockIcon,
  CalendarClockIcon,
  GaugeIcon,
  TimerIcon,
} from "lucide-react";
import { useMemo } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { useMe } from "@/features/account/hooks/use-me";
import { useNow } from "@/features/auth/hooks/use-now";
import { ClockCard } from "@/features/dashboard/components/ClockCard";
import { RecentHistory } from "@/features/dashboard/components/RecentHistory";
import { StatTile } from "@/features/dashboard/components/StatTile";
import { WeekHoursChart } from "@/features/dashboard/components/WeekHoursChart";
import { getEmployeeDashboard } from "@/features/dashboard/dashboard-data";
import { formatMinutes } from "@/features/dashboard/format";
import { formatDay, isoWeek, minutesOfDay, today as dayOf } from "@/lib/day";
import { useClock } from "../dashboard/hooks/use-clock";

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
  // Recomputed once a day, not every time the clock ticks.
  const data = useMemo(() => getEmployeeDashboard(today), [today]);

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

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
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
      </header>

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
          onClockIn={clockIn}
          onClockOut={clockOut}
        />
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile
          label="Heures cette semaine"
          value={formatMinutes(data.weekMinutes)}
          icon={TimerIcon}
        />
        <StatTile
          label="Ponctualité"
          value={
            data.punctualityRate === null ? "--" : `${data.punctualityRate} %`
          }
          hint="Arrivées à l'heure ce mois"
          icon={GaugeIcon}
        />
        <StatTile
          label="Retards"
          value={String(data.lateCount)}
          hint="Ce mois"
          icon={AlarmClockIcon}
        />
        <StatTile
          label="Heures supplémentaires"
          value={formatMinutes(data.overtimeMinutes)}
          hint="Ce mois"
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
            <WeekHoursChart week={data.week} now={now} />
          </div>
        </section>

        <section className="rounded-xl border border-border bg-card p-6 shadow-soft lg:col-span-2">
          <h2 className="text-base font-semibold">Historique récent</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Vos derniers pointages
          </p>
          <div className="mt-2">
            <RecentHistory events={data.history} now={now} />
          </div>
        </section>
      </div>
    </div>
  );
}
