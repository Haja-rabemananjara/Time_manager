import type { SettingKey } from "./types";

export type Field = {
  key: SettingKey;
  label: string;
  hint: string;
  unit: string;
  min: number;
  max: number;
  /** Empty means "no limit". */
  optional?: boolean;
};

export type Section = { title: string; description: string; fields: Field[] };

/** The screen, section by section. Ranges match the server's. */
export const SECTIONS: Section[] = [
  {
    title: "Durée du travail et repos",
    description:
      "Les seuils des alertes légales. Par défaut, ceux du Code du travail ; un accord d'entreprise peut les ajuster dans les limites indiquées.",
    fields: [
      {
        key: "daily_max_hours",
        label: "Maximum par jour",
        hint: "Loi : 10 h, jusqu'à 12 h par accord.",
        unit: "h",
        min: 1,
        max: 12,
      },
      {
        key: "weekly_max_hours",
        label: "Maximum par semaine",
        hint: "Loi : 48 h au plus.",
        unit: "h",
        min: 1,
        max: 48,
      },
      {
        key: "weekly_average_max_hours",
        label: "Moyenne sur 12 semaines",
        hint: "Loi : 44 h, jusqu'à 46 h par accord.",
        unit: "h",
        min: 1,
        max: 46,
      },
      {
        key: "daily_rest_hours",
        label: "Repos entre deux journées",
        hint: "Loi : 11 h, jusqu'à 9 h par accord.",
        unit: "h",
        min: 9,
        max: 24,
      },
      {
        key: "weekly_rest_hours",
        label: "Repos hebdomadaire",
        hint: "Loi : 35 h d'affilée au moins.",
        unit: "h",
        min: 35,
        max: 72,
      },
    ],
  },
  {
    title: "Pointage",
    description: "Ce que l'application signale pendant et après la journée.",
    fields: [
      {
        key: "incomplete_after_hours",
        label: "Pointage oublié après",
        hint: "Un pointage resté ouvert plus longtemps est marqué incomplet. Toujours plus que le maximum par jour.",
        unit: "h",
        min: 12,
        max: 24,
      },
      {
        key: "long_shift_warning_min",
        label: "Alerte de journée longue après",
        hint: "Le salarié est prévenu une fois ce temps de travail atteint.",
        unit: "min",
        min: 60,
        max: 720,
      },
    ],
  },
  {
    title: "Télétravail",
    description: "La règle appliquée aux jours de télétravail de chacun.",
    fields: [
      {
        key: "remote_max_days_per_week",
        label: "Jours de télétravail par semaine",
        hint: "Vide : pas de limite.",
        unit: "jours",
        min: 0,
        max: 5,
        optional: true,
      },
    ],
  },
  {
    title: "Rappels de pointage",
    description:
      "Les délais proposés par défaut. Chaque salarié peut choisir les siens dans ses paramètres.",
    fields: [
      {
        key: "default_first_reminder_min",
        label: "Premier rappel d'arrivée",
        hint: "Avant le début de la journée.",
        unit: "min",
        min: 1,
        max: 120,
      },
      {
        key: "default_second_reminder_min",
        label: "Second rappel d'arrivée",
        hint: "Avant le début de la journée.",
        unit: "min",
        min: 1,
        max: 120,
      },
      {
        key: "default_clock_out_reminder_min",
        label: "Rappel de départ",
        hint: "Avant la fin de la journée.",
        unit: "min",
        min: 1,
        max: 120,
      },
    ],
  },
  {
    title: "Données personnelles",
    description:
      "Combien de temps garder un compte après le départ d'un salarié.",
    fields: [
      {
        key: "anonymize_after_years",
        label: "Conservation après départ",
        hint: "Passé ce délai, le compte désactivé est anonymisé. Loi : de 1 an (Code du travail) à 5 ans (CNIL).",
        unit: "ans",
        min: 1,
        max: 5,
      },
    ],
  },
];

export const FIELDS: Field[] = SECTIONS.flatMap((section) => section.fields);
