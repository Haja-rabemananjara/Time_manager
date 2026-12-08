import {
  AlarmClockIcon,
  CalendarClockIcon,
  GaugeIcon,
  TimerIcon,
} from "lucide-react";
import { useMemo } from "react";

import { useMe } from "@/features/account/hooks/use-me";
import { useNow } from "@/features/auth/hooks/use-now";
import { ClockCard } from "@/features/dashboard/components/ClockCard";
import { RecentHistory } from "@/features/dashboard/components/RecentHistory";
import { StatTile } from "@/features/dashboard/components/StatTile";
import { WeekHoursChart } from "@/features/dashboard/components/WeekHoursChart";
import { getEmployeeDashboard } from "@/features/dashboard/dashboard-data";
import { formatMinutes } from "@/features/dashboard/format";
import { formatDay, isoWeek, today as dayOf } from "@/lib/day";
import { useClock } from "../dashboard/hooks/use-clock";

/** Employee dashboard: today's clock, key figures, the week and recent history. */
export function HomePage() {
  const now = useNow(10_000);
  const { state } = useMe();
  const today = dayOf(now);
  // Recomputed once a day, not every time the clock ticks.
  const data = useMemo(() => getEmployeeDashboard(today), [today]);

  const hour = now.getHours();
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
        <h1 className="text-2xl font-bold tracking-tight">
          {firstName ? `${greeting}, ${firstName}` : greeting}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground first-letter:uppercase">
          {date} · Semaine {week}
        </p>
      </header>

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
