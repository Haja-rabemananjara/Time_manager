import { describe, expect, it } from "vitest";

import type { TokenClaims } from "@/features/auth/jwt";

import { canDecideFor, emptyTeamText, scopeOf } from "./scene-rights";

const user = (role: TokenClaims["role"]): TokenClaims => ({
  email: "moi@example.test",
  role,
  exp: 0,
  user_id: "me",
});
const visible = new Set(["me", "member"]);

describe("scopeOf", () => {
  it("follows what the API returns to each role", () => {
    expect(scopeOf(user("admin"))).toBe("company");
    expect(scopeOf(user("manager"))).toBe("team");
    expect(scopeOf(user("employee"))).toBe("self");
    expect(scopeOf(null)).toBe("self");
  });
});

describe("canDecideFor", () => {
  it("lets an admin decide for anyone else", () => {
    expect(canDecideFor(user("admin"), "member", visible)).toBe(true);
  });

  it("lets a manager decide for the members they can see, and nobody else", () => {
    expect(canDecideFor(user("manager"), "member", visible)).toBe(true);
    expect(canDecideFor(user("manager"), "stranger", visible)).toBe(false);
  });

  it("never lets an employee decide", () => {
    expect(canDecideFor(user("employee"), "member", visible)).toBe(false);
    expect(canDecideFor(null, "member", visible)).toBe(false);
  });

  it("never lets anyone decide on their own request", () => {
    expect(canDecideFor(user("manager"), "me", visible)).toBe(false);
    expect(canDecideFor(user("admin"), "me", visible)).toBe(false);
  });
});

describe("emptyTeamText", () => {
  it("only calls a team empty when the whole company is visible", () => {
    expect(emptyTeamText("company")).toBe("Équipe vide");
    expect(emptyTeamText("team")).toBe("Hors de votre périmètre");
    expect(emptyTeamText("self")).toBe("Hors de votre périmètre");
  });
});
