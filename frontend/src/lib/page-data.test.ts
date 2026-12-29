import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import { fakeToken } from "@/test/fake-token";

import { prefetchPageData } from "./page-data";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

const TEAMS = [
  { id: "t1", name: "Agence", manager: { id: "m9" } },
  { id: "t2", name: "Siège", manager: { id: "u1" } },
];

/** Teams on /v1/teams/, an empty page anywhere else. */
function backend() {
  mockedFetch.mockImplementation((input) => {
    const url = String(input);
    const results = url.startsWith("/v1/teams/") ? TEAMS : [];
    return Promise.resolve(
      new Response(
        JSON.stringify({ count: results.length, next: null, results }),
      ),
    );
  });
}

const signIn = (role: "employee" | "manager" | "admin") =>
  sessionStorage.setItem(
    "tm.access",
    fakeToken(role, "lea@pb.fr", { user_id: "u1" }),
  );

const client = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } });

const urls = () => mockedFetch.mock.calls.map(([input]) => String(input));

describe("prefetchPageData", () => {
  beforeEach(backend);
  afterEach(() => {
    mockedFetch.mockReset();
    sessionStorage.clear();
  });

  it("loads nothing before the sign-in", async () => {
    await prefetchPageData("/accueil", client());
    expect(mockedFetch).not.toHaveBeenCalled();
  });

  it("leaves the pages without a prefetch to load their own data", async () => {
    signIn("employee");
    await prefetchPageData("/parametres", client());
    expect(mockedFetch).not.toHaveBeenCalled();
  });

  it.each(["/accueil", "/pointages", "/planning"])(
    "fills the cache with what %s shows first",
    async (path) => {
      signIn("employee");
      const cache = client();
      await prefetchPageData(path, cache);
      expect(mockedFetch).toHaveBeenCalled();
      expect(cache.getQueryCache().getAll().length).toBeGreaterThan(0);
    },
  );

  it("opens the manager's own team", async () => {
    signIn("manager");
    await prefetchPageData("/manager", client());
    expect(urls().some((url) => url.includes("t2"))).toBe(true);
    expect(urls().some((url) => url.includes("t1"))).toBe(false);
  });

  it("opens the first team for an admin", async () => {
    signIn("admin");
    await prefetchPageData("/manager", client());
    expect(urls().some((url) => url.includes("t1"))).toBe(true);
  });

  it("loads no team data when the person manages none", async () => {
    signIn("manager");
    mockedFetch.mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ count: 0, next: null, results: [] })),
      ),
    );
    await prefetchPageData("/manager", client());
    expect(urls().some((url) => url.includes("t1") || url.includes("t2"))).toBe(
      false,
    );
  });
});
