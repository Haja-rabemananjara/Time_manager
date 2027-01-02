import { addDays, type Day } from "./day";

/**
 * French public holidays, the same rule as the server (backend/core/holidays.py):
 * the eleven days of article L3133-1 of the Code du travail, computed for any
 * year. Nothing is owed on those days, so the planning shows them as such.
 */

/** Easter Sunday, with the Gregorian algorithm of Meeus. */
export function easter(year: number): Day {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d =
    (19 * a +
      b -
      Math.floor(b / 4) -
      Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) +
      15) %
    30;
  const e = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - d - (c % 4)) % 7;
  const f = d + e - 7 * Math.floor((a + 11 * d + 22 * e) / 451) + 114;
  const month = String(Math.floor(f / 31)).padStart(2, "0");
  const day = String((f % 31) + 1).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const cache = new Map<number, Map<Day, string>>();

function holidaysOf(year: number): Map<Day, string> {
  let found = cache.get(year);
  if (!found) {
    const sunday = easter(year);
    found = new Map([
      [`${year}-01-01`, "Jour de l'an"],
      [addDays(sunday, 1), "Lundi de Pâques"],
      [`${year}-05-01`, "Fête du Travail"],
      [`${year}-05-08`, "Victoire 1945"],
      [addDays(sunday, 39), "Ascension"],
      [addDays(sunday, 50), "Lundi de Pentecôte"],
      [`${year}-07-14`, "Fête nationale"],
      [`${year}-08-15`, "Assomption"],
      [`${year}-11-01`, "Toussaint"],
      [`${year}-11-11`, "Armistice 1918"],
      [`${year}-12-25`, "Noël"],
    ]);
    cache.set(year, found);
  }
  return found;
}

/** Name of the public holiday, null on any other day. */
export function holidayName(day: Day): string | null {
  return holidaysOf(Number(day.slice(0, 4))).get(day) ?? null;
}
