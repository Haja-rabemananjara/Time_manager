import { describe, expect, it } from "vitest";

import { fakeToken } from "@/test/fake-token";

import { decodeToken } from "./jwt";

describe("decodeToken", () => {
  it("reads email and role from the access token", () => {
    const claims = decodeToken(fakeToken("manager", "chef@primebank.fr"));
    expect(claims?.email).toBe("chef@primebank.fr");
    expect(claims?.role).toBe("manager");
  });

  it("handles accents in the payload", () => {
    expect(
      decodeToken(fakeToken("employee", "élodie@primebank.fr"))?.email,
    ).toBe("élodie@primebank.fr");
  });

  it.each(["", "not-a-token", "a.%%%.c", "a.e30.c"])(
    "returns null for an invalid token (%s)",
    (token) => {
      expect(decodeToken(token)).toBeNull();
    },
  );
});
