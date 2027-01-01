import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import { en } from "./locales/en";
import { fr } from "./locales/fr";
import type { Language } from "./types";

export const resources = {
  fr: { translation: fr },
  en: { translation: en },
} as const;

/** The locale used for dates and numbers in each language. */
export const LOCALES: Record<Language, string> = {
  fr: "fr-FR",
  // British English: 24-hour clock and day before month, as in France.
  en: "en-GB",
};

void i18n.use(initReactI18next).init({
  resources,
  lng: "fr",
  fallbackLng: "fr",
  interpolation: { escapeValue: false },
});

/** The language shown now. */
export const currentLanguage = (): Language =>
  i18n.language === "en" ? "en" : "fr";

/** The locale of the language shown now, for Intl and toLocale*String. */
export const currentLocale = () => LOCALES[currentLanguage()];

/** Switches every text, and tells screen readers the page language. */
export function setLanguage(language: Language) {
  document.documentElement.lang = language;
  if (i18n.language !== language) void i18n.changeLanguage(language);
}

export default i18n;
