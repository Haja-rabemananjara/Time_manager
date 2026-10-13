import {
  CloudDrizzleIcon,
  CloudFogIcon,
  CloudIcon,
  CloudLightningIcon,
  CloudRainIcon,
  CloudSnowIcon,
  CloudSunIcon,
  SunIcon,
  type LucideIcon,
} from "lucide-react";

import type { Weather, WeatherKind } from "../hooks/use-weather";

export const WEATHER_ICONS: Record<WeatherKind, LucideIcon> = {
  clear: SunIcon,
  partly: CloudSunIcon,
  cloudy: CloudIcon,
  fog: CloudFogIcon,
  drizzle: CloudDrizzleIcon,
  rain: CloudRainIcon,
  snow: CloudSnowIcon,
  storm: CloudLightningIcon,
};

export const DAY_START_HOUR = 8;
export const DAY_END_HOUR = 18;

// Panel background by weather: lighter when sunny, darker as the sky closes in.
const SKY_BACKGROUND: Record<WeatherKind, string> = {
  clear: "bg-sky-clear",
  partly: "bg-brand-deep",
  cloudy: "bg-sky-cloudy",
  fog: "bg-sky-cloudy",
  drizzle: "bg-sky-cloudy",
  rain: "bg-sky-rain",
  snow: "bg-sky-rain",
  storm: "bg-sky-storm",
};

export function skyBackground(weather: Weather | null): string {
  if (!weather) return "bg-brand-deep";
  if (!weather.isDay) return "bg-sky-night";
  return SKY_BACKGROUND[weather.kind];
}
