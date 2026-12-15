export type Theme = "light" | "dark" | "system";
export type FontScale = 90 | 100 | 115 | 130;

/** How the app looks for the signed-in person (GET /v1/users/me/preferences/). */
export type Appearance = {
  theme: Theme;
  font_scale: FontScale;
  reduce_motion: boolean;
};

export const DEFAULT_APPEARANCE: Appearance = {
  theme: "system",
  font_scale: 100,
  reduce_motion: false,
};

export const THEME_OPTIONS: { value: Theme; label: string }[] = [
  { value: "light", label: "Clair" },
  { value: "dark", label: "Sombre" },
  { value: "system", label: "Automatique" },
];

export const FONT_SCALE_OPTIONS: { value: FontScale; label: string }[] = [
  { value: 90, label: "Petit" },
  { value: 100, label: "Normal" },
  { value: 115, label: "Grand" },
  { value: 130, label: "Très grand" },
];
