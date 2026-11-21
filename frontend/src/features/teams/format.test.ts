import { describe, expect, it } from "vitest";

import { personInitials, personName, teamInitials } from "./format";

const person = {
  id: "u1",
  email: "a@pb.fr",
  first_name: "",
  last_name: "",
  role: "employee" as const,
  is_active: true,
};

describe("personName", () => {
  it("joins the first and last names", () => {
    expect(
      personName({ ...person, first_name: "Amina", last_name: "Diallo" }),
    ).toBe("Amina Diallo");
  });

  it("falls back to the e-mail when the name is empty", () => {
    expect(personName(person)).toBe("a@pb.fr");
  });
});

describe("personInitials", () => {
  it("takes the first letter of each name", () => {
    expect(
      personInitials({ ...person, first_name: "Amina", last_name: "Diallo" }),
    ).toBe("AD");
  });

  it("falls back to the e-mail when the name is empty", () => {
    expect(personInitials(person)).toBe("A");
  });
});

describe("teamInitials", () => {
  it("keeps the first letter of the first two words", () => {
    expect(teamInitials("Agence Paris Opéra")).toBe("AP");
    expect(teamInitials("  support ")).toBe("S");
  });
});
