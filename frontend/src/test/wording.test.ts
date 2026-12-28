/**
 * No text of the app blames or pressures people (UI_GUIDELINES, section 9).
 *
 * A list of phrases never replaces a review: it only keeps the known ones out.
 */
const FORBIDDEN = [
  /vous n'avez (rien fait|pas encore|toujours pas)/i,
  /vous (auriez dû|devriez)/i,
  /(encore|déjà) (oublié|en retard)/i,
  /(dommage|tant pis|quel gâchis|vous nous manque)/i,
  /(dernière chance|dépêchez-vous|vite !|plus que \d+)/i,
  /non merci, je/i,
  /tout le monde (l')?a déjà|vos collègues ont/i,
];

const sources = import.meta.glob<string>(
  ["../**/*.{ts,tsx}", "!../**/*.test.{ts,tsx}", "!../test/**"],
  { query: "?raw", import: "default", eager: true },
);

/** One line, straight apostrophes: a sentence may be cut by the formatter. */
const flat = (text: string) => text.replace(/\s+/g, " ").replace(/’/g, "'");

describe("wording", () => {
  it("reads the pages", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(100);
  });

  it.each(FORBIDDEN)("never says %s", (phrase) => {
    const found = Object.entries(sources)
      .filter(([, text]) => phrase.test(flat(text)))
      .map(([file]) => file);
    expect(found).toEqual([]);
  });
});
