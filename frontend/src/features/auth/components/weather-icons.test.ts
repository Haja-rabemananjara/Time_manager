import { describe, expect, it } from "vitest";

import { skyBackground, WEATHER_ICONS } from "./weather-icons";

const weather = (kind: "clear" | "rain" | "storm", isDay = true) => ({
  city: "Paris",
  temperature: 14,
  kind,
  label: "",
  isDay,
});

describe("skyBackground", () => {
  it("follows the weather during the day", () => {
    expect(skyBackground(weather("clear"))).toBe("bg-sky-clear");
    expect(skyBackground(weather("rain"))).toBe("bg-sky-rain");
    expect(skyBackground(weather("storm"))).toBe("bg-sky-storm");
  });

  it("uses the night sky after sunset", () => {
    expect(skyBackground(weather("clear", false))).toBe("bg-sky-night");
  });

  it("falls back to the brand green without weather", () => {
    expect(skyBackground(null)).toBe("bg-brand-deep");
  });

  it("has an icon for every kind of weather", () => {
    expect(Object.keys(WEATHER_ICONS)).toHaveLength(8);
  });
});
