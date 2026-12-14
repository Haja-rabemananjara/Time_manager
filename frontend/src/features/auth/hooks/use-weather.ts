import { useEffect, useState } from "react";

export type WeatherKind =
  "clear" | "partly" | "cloudy" | "fog" | "drizzle" | "rain" | "snow" | "storm";

export type Weather = {
  city: string;
  temperature: number;
  kind: WeatherKind;
  label: string;
  isDay: boolean;
};

type Location = { city: string; latitude: number; longitude: number };

// Head office location. Open-Meteo is free, keyless, and needs no user geolocation.
const HEAD_OFFICE: Location = {
  city: "Paris",
  latitude: 48.8566,
  longitude: 2.3522,
};
const REFRESH_MS = 30 * 60 * 1000;
const CACHE_KEY = "tm.weather";

// WMO weather codes: https://open-meteo.com/en/docs
function describe(code: number): { kind: WeatherKind; label: string } {
  if (code === 0) return { kind: "clear", label: "Ciel dégagé" };
  if (code <= 2) return { kind: "partly", label: "Éclaircies" };
  if (code === 3) return { kind: "cloudy", label: "Couvert" };
  if (code === 45 || code === 48) return { kind: "fog", label: "Brouillard" };
  if (code >= 51 && code <= 57) return { kind: "drizzle", label: "Bruine" };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82))
    return { kind: "rain", label: "Pluie" };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86)
    return { kind: "snow", label: "Neige" };
  if (code >= 95) return { kind: "storm", label: "Orage" };
  return { kind: "cloudy", label: "Nuageux" };
}

function readCache(): Weather | null {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const { savedAt, weather } = JSON.parse(raw) as {
      savedAt: number;
      weather: Weather;
    };
    return Date.now() - savedAt < REFRESH_MS ? weather : null;
  } catch {
    return null;
  }
}

function writeCache(weather: Weather) {
  try {
    sessionStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ savedAt: Date.now(), weather }),
    );
  } catch {
    // Storage unavailable (private mode): the weather is simply refetched.
  }
}

async function fetchWeather(location: Location): Promise<Weather> {
  const params = new URLSearchParams({
    latitude: String(location.latitude),
    longitude: String(location.longitude),
    current: "temperature_2m,weather_code,is_day",
    timezone: "Europe/Paris",
  });
  const response = await fetch(
    `https://api.open-meteo.com/v1/forecast?${params}`,
  );
  if (!response.ok) throw new Error(`Weather HTTP ${response.status}`);
  const data = (await response.json()) as {
    current: { temperature_2m: number; weather_code: number; is_day: number };
  };
  return {
    city: location.city,
    temperature: Math.round(data.current.temperature_2m),
    isDay: data.current.is_day === 1,
    ...describe(data.current.weather_code),
  };
}

/** Current weather at the head office, or null while loading or if the service is unreachable. */
export function useWeather(location: Location = HEAD_OFFICE): Weather | null {
  const [weather, setWeather] = useState<Weather | null>(readCache);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const fresh = await fetchWeather(location);
        if (!cancelled) {
          setWeather(fresh);
          writeCache(fresh);
        }
      } catch {
        // Decorative feature: on failure the page simply shows no weather.
      }
    }
    if (!readCache()) void load();
    const id = window.setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [location]);

  return weather;
}
