import { z } from "zod";

/** Same rule as the API (apps/users/phone.py), which also drops the separators. */
const FRENCH = String.raw`(?:0|\+33)[1-9][0-9]{8}`;
const ABROAD = String.raw`\+(?!33)[1-9][0-9]{7,14}`;
const NUMBER = new RegExp(`^(?:${FRENCH}|${ABROAD})$`);

export const isPhone = (value: string) =>
  NUMBER.test(value.replace(/[\s.()-]/g, ""));

/** An optional phone number, for every form that asks for one. */
export const phoneSchema = z
  .string()
  .trim()
  .max(20, "20 caractères maximum.")
  .refine(
    (value) => value === "" || isPhone(value),
    "Numéro invalide. Exemples : 06 12 34 56 78 ou +33 6 12 34 56 78.",
  );
