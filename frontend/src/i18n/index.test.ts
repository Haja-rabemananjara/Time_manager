import { afterEach, describe, expect, it } from "vitest";

import i18n, { currentLanguage, currentLocale, setLanguage } from "./index";

describe("i18n", () => {
  afterEach(() => setLanguage("fr"));

  it("speaks French by default", () => {
    expect(currentLanguage()).toBe("fr");
    expect(currentLocale()).toBe("fr-FR");
    expect(i18n.t("language.en")).toBe("English");
  });

  it("switches the texts and the page language", () => {
    setLanguage("en");
    expect(currentLanguage()).toBe("en");
    expect(currentLocale()).toBe("en-GB");
    expect(document.documentElement.lang).toBe("en");
  });
});
