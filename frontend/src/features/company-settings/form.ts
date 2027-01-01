import { FIELDS } from "./fields";
import type { CompanySettings, SettingKey } from "./types";

export type FormValues = Record<SettingKey, string>;
export type FormErrors = Partial<Record<SettingKey, string>>;

/** The saved settings as the inputs show them; no limit is an empty field. */
export function toForm(saved: CompanySettings): FormValues {
  return Object.fromEntries(
    FIELDS.map(({ key }) => [
      key,
      saved[key] === null ? "" : String(saved[key]),
    ]),
  ) as FormValues;
}

const valueOf = (raw: string) => (raw.trim() === "" ? null : Number(raw));

/** One message per wrong field, checked before anything is sent. */
export function validate(values: FormValues): FormErrors {
  const errors: FormErrors = {};
  for (const field of FIELDS) {
    const value = valueOf(values[field.key]);
    if (value === null) {
      if (!field.optional) errors[field.key] = "Indiquez une valeur.";
    } else if (
      !Number.isInteger(value) ||
      value < field.min ||
      value > field.max
    ) {
      errors[field.key] = `Entre ${field.min} et ${field.max} ${field.unit}.`;
    }
  }
  const average = Number(values.weekly_average_max_hours);
  const weekly = Number(values.weekly_max_hours);
  if (
    !errors.weekly_average_max_hours &&
    !errors.weekly_max_hours &&
    average > weekly
  ) {
    errors.weekly_average_max_hours = "Pas plus que le maximum par semaine.";
  }
  const daily = Number(values.daily_max_hours);
  const forgotten = Number(values.incomplete_after_hours);
  if (
    !errors.daily_max_hours &&
    !errors.incomplete_after_hours &&
    forgotten <= daily
  ) {
    errors.incomplete_after_hours = "Plus que le maximum par jour.";
  }
  return errors;
}

/** Only what differs from the saved settings goes to the server. */
export function changesOf(
  values: FormValues,
  saved: CompanySettings,
): Partial<Record<SettingKey, number | null>> {
  const changes: Partial<Record<SettingKey, number | null>> = {};
  for (const { key } of FIELDS) {
    const value = valueOf(values[key]);
    if (value !== saved[key]) changes[key] = value;
  }
  return changes;
}
