export type Theme = "light" | "dark" | "system";
export type FontScale = 90 | 100 | 115 | 130;
/** A catalogue design, or "custom" for the person's imported image. */
export type Wallpaper =
  "none" | "aurora" | "forest" | "lagoon" | "dune" | "night" | "custom";

/** How the app looks for the signed-in person (GET /v1/users/me/preferences/). */
export type Appearance = {
  theme: Theme;
  font_scale: FontScale;
  reduce_motion: boolean;
  wallpaper: Wallpaper;
  /** Read-only: an imported image exists on the server. */
  has_wallpaper_image: boolean;
};

/** Clock reminders and e-mails. A null delay means the company's one. */
export type Reminders = {
  reminders_enabled: boolean;
  first_clock_in_reminder_min: number | null;
  second_clock_in_reminder_min: number | null;
  clock_out_reminder_min: number | null;
  /** Read-only: the company delays, used when a personal one is null. */
  reminder_defaults: { first: number; second: number; clock_out: number };
  channel_email: boolean;
};

/** Everything GET /v1/users/me/preferences/ returns. */
export type Preferences = Appearance & Reminders;

/** Delays offered, in minutes before the start or the end of the day. */
export const DELAY_CHOICES = [5, 10, 15, 20, 30, 45, 60, 90, 120];

export const DEFAULT_APPEARANCE: Appearance = {
  theme: "system",
  font_scale: 100,
  reduce_motion: false,
  wallpaper: "none",
  has_wallpaper_image: false,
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

/**
 * Designs drawn in CSS (classes .wallpaper-<value> in index.css): no file to
 * download, and each one has a light and a dark version so text stays readable.
 */
export const CATALOGUE: {
  value: Exclude<Wallpaper, "custom">;
  label: string;
}[] = [
  { value: "none", label: "Aucun" },
  { value: "aurora", label: "Aurore" },
  { value: "forest", label: "Forêt" },
  { value: "lagoon", label: "Lagon" },
  { value: "dune", label: "Dune" },
  { value: "night", label: "Nuit" },
];
