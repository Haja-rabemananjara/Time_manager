import { describe, expect, it } from "vitest";

import { easter, holidayName } from "./holidays";

describe("holidays", () => {
  it("finds Easter like the server", () => {
    expect(easter(2026)).toBe("2026-04-05");
    expect(easter(2027)).toBe("2027-03-28");
    expect(easter(2038)).toBe("2038-04-25");
  });

  it("names the fixed and the moving days", () => {
    expect(holidayName("2027-01-01")).toBe("Jour de l'an");
    expect(holidayName("2026-12-25")).toBe("Noël");
    expect(holidayName("2027-03-29")).toBe("Lundi de Pâques");
    expect(holidayName("2027-05-06")).toBe("Ascension");
    expect(holidayName("2027-05-17")).toBe("Lundi de Pentecôte");
  });

  it("gives null on an ordinary day", () => {
    expect(holidayName("2027-01-04")).toBeNull();
    expect(holidayName("2026-12-24")).toBeNull();
  });
});
