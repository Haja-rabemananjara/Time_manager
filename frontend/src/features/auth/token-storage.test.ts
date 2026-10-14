import { beforeEach, describe, expect, it } from "vitest";

import { fakeToken } from "@/test/fake-token";

import {
  clearTokens,
  getAccessToken,
  getCurrentUser,
  getRefreshToken,
  saveTokens,
} from "./token-storage";

describe("token storage", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("keeps the tokens for the tab only by default", () => {
    saveTokens({ access: "a", refresh: "r" }, false);
    expect(sessionStorage.getItem("tm.access")).toBe("a");
    expect(localStorage.getItem("tm.access")).toBeNull();
    expect(getAccessToken()).toBe("a");
    expect(getRefreshToken()).toBe("r");
  });

  it("keeps the tokens after the browser closes with 'Rester connecté'", () => {
    saveTokens({ access: "a", refresh: "r" }, true);
    expect(localStorage.getItem("tm.refresh")).toBe("r");
    expect(sessionStorage.getItem("tm.refresh")).toBeNull();
  });

  it("returns the current user from the access token", () => {
    saveTokens({ access: fakeToken("admin"), refresh: "r" }, false);
    expect(getCurrentUser()?.role).toBe("admin");
  });

  it("forgets everything on clear", () => {
    saveTokens({ access: "a", refresh: "r" }, true);
    clearTokens();
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
    expect(getCurrentUser()).toBeNull();
  });
});
