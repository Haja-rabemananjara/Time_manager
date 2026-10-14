import { cn } from "cn";
import primebankLogo from "@/assets/primebank-logo.webp";

import { LiquidOrb } from "@/components/shared/LiquidOrb";

import { useNow } from "../hooks/use-now";
import { useWeather } from "../hooks/use-weather";
import {
  DAY_END_HOUR,
  DAY_START_HOUR,
  WEATHER_ICONS,
  skyBackground,
} from "./weather-icons";
import { DayTimeline } from "./DayTimeline";

export function LoginBrandPanel() {
  const now = useNow();
  const weather = useWeather();
  const WeatherIcon = weather ? WEATHER_ICONS[weather.kind] : null;
  const date = now.toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const time = now.toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div className="relative hidden w-[55%] shrink-0 lg:block">
      {/* Second, lighter curve behind the panel, like a wave. */}
      <span
        aria-hidden
        className="absolute inset-0 bg-primary-soft [clip-path:ellipse(100%_84%_at_0%_50%)]"
      />
      <aside
        className={cn(
          "relative flex h-full flex-col justify-center overflow-hidden bg-[radial-gradient(120%_90%_at_15%_0%,hsl(var(--brand-deep-2))_0%,transparent_65%)] px-14 py-12 text-background transition-colors duration-300 [clip-path:ellipse(96%_80%_at_0%_50%)] xl:px-20",
          skyBackground(weather),
        )}
      >
        <LiquidOrb className="-bottom-28 right-[8%] size-80" />
        <LiquidOrb variant="glass" className="top-[9%] right-[16%] size-40" />
        <LiquidOrb drift className="top-[44%] right-[10%] size-14" />

        <div className="relative flex w-full max-w-md flex-col gap-12">
          <div className="flex items-center gap-4">
            <img src={primebankLogo} alt="" className="size-20 rounded-2xl" />
            <div className="leading-tight">
              <p className="text-xl font-semibold">PrimeBank</p>
              <p className="text-sm text-background/70">Time Manager</p>
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold tracking-wider text-background/70 uppercase">
              <span>{date}</span>
              {weather && WeatherIcon && (
                <span className="flex items-center gap-1.5">
                  <span aria-hidden>·</span>
                  <WeatherIcon className="size-3.5" aria-hidden />
                  <span>
                    {weather.city} {weather.temperature}° · {weather.label}
                  </span>
                </span>
              )}
            </div>
            <p
              className="mt-3 text-6xl font-medium tracking-tighter tabular-nums xl:text-7xl"
              aria-label={`Il est ${time}`}
            >
              {time}
            </p>
            <p className="mt-6 max-w-sm text-lg leading-relaxed text-background/80">
              Le temps de travail de vos équipes, suivi avec justesse.
            </p>
          </div>

          <div>
            <DayTimeline
              now={now}
              startHour={DAY_START_HOUR}
              endHour={DAY_END_HOUR}
              weather={weather?.kind}
            />
            <p className="mt-8 text-xs text-background/60">
              Espace réservé aux collaborateurs PrimeBank.
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
}
