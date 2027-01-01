import type { fr } from "./locales/fr";

/** The same keys as French, each with its own text. */
type Shape<T> = { [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

export type Translation = Shape<typeof fr>;

export const LANGUAGES = ["fr", "en"] as const;
export type Language = (typeof LANGUAGES)[number];
