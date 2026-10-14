import { cn } from "cn";
import primebankLogo from "@/assets/primebank-logo.webp";

import { LiquidOrb } from "@/components/shared/LiquidOrb";

import { useNow } from "../hooks/use-now";
import { useWeather } from "../hooks/use-weather";
import { describeDay } from "../day-progress";
import { DayTimeline } from "./DayTimeline";
import {
  DAY_END_HOUR,
  DAY_START_HOUR,
  WEATHER_ICONS,
  skyBackground,
} from "./weather-icons";

/** Mobile and tablet version of the brand panel: everything above the form, no scrolling needed. */
export function LoginMobileHeader() {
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
  const { caption } = describeDay(now, DAY_START_HOUR, DAY_END_HOUR);

  return (
    <header
      className={cn(
        "relative overflow-hidden bg-[radial-gradient(120%_90%_at_15%_0%,hsl(var(--brand-deep-2))_0%,transparent_65%)] px-6 pt-6 pb-16 text-background transition-colors duration-300 [clip-path:ellipse(140%_100%_at_50%_0%)] sm:px-10",
        skyBackground(weather),
      )}
    >
      <LiquidOrb className="-right-16 -bottom-20 size-48" />
      <LiquidOrb variant="glass" className="-top-10 right-28 size-24" />
      <div className="relative mx-auto max-w-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src={primebankLogo} alt="" className="size-18 rounded-2xl" />
            <div className="leading-tight">
              <p className="text-lg font-semibold">PrimeBank</p>
              <p className="text-xs text-background/70">Time Manager</p>
            </div>
          </div>
          {weather && WeatherIcon && (
            <p className="flex items-center gap-1.5 text-xs text-background/70">
              <WeatherIcon className="size-4" aria-hidden />
              <span>
                {weather.city} {weather.temperature}°
                <span className="sr-only"> · {weather.label}</span>
              </span>
            </p>
          )}
        </div>

        <div className="mt-5 flex items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold tracking-wider text-background/70 uppercase">
              {date}
            </p>
            <p
              className="mt-1 text-5xl font-medium tracking-tighter tabular-nums"
              aria-label={`Il est ${time}`}
            >
              {time}
            </p>
          </div>
          <div className="w-32 shrink-0 sm:w-40">
            <DayTimeline
              now={now}
              startHour={DAY_START_HOUR}
              endHour={DAY_END_HOUR}
              weather={weather?.kind}
              compact
            />
          </div>
        </div>
        <p className="mt-3 text-xs text-background/75 tabular-nums">
          {caption}
        </p>
      </div>
    </header>
  );
}
