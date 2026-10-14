import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "./api-client";

const ACCESS_KEY = "tm.access";
const REFRESH_KEY = "tm.refresh";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("apiFetch", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem(ACCESS_KEY, "old-access");
    localStorage.setItem(REFRESH_KEY, "valid-refresh");
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("attaches the Authorization header", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(jsonResponse({ ok: true }));

    await apiFetch("/v1/users/");

    const [, options] = fetchMock.mock.calls[0];
    const headers = new Headers(options?.headers);
    expect(headers.get("Authorization")).toBe("Bearer old-access");
  });

  it("refreshes the token on 401 and retries the request", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse({ detail: "expired" }, 401)) // 1re requête -> 401
      .mockResolvedValueOnce(
        jsonResponse({ access: "new-access", refresh: "new-refresh" }),
      ) // refresh OK
      .mockResolvedValueOnce(jsonResponse({ ok: true })); // rejeu -> 200

    const response = await apiFetch("/v1/users/");

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const [, retryOptions] = fetchMock.mock.calls[2];
    const headers = new Headers(retryOptions?.headers);
    expect(headers.get("Authorization")).toBe("Bearer new-access");
    expect(localStorage.getItem(ACCESS_KEY)).toBe("new-access");
  });

  it("redirects to /connexion when refresh fails", async () => {
    const assignMock = vi.fn();
    vi.stubGlobal("location", { pathname: "/accueil", assign: assignMock });

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse({ detail: "expired" }, 401)) // requête -> 401
      .mockResolvedValueOnce(jsonResponse({ detail: "invalid" }, 401)); // refresh -> 401 aussi

    await apiFetch("/v1/users/");

    expect(assignMock).toHaveBeenCalledWith("/connexion");
    expect(localStorage.getItem(ACCESS_KEY)).toBeNull(); // tokens vidés
  });

  it("redirects when there is no refresh token at all", async () => {
    localStorage.removeItem(REFRESH_KEY);
    sessionStorage.removeItem(REFRESH_KEY);
    const assignMock = vi.fn();
    vi.stubGlobal("location", { pathname: "/accueil", assign: assignMock });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({ detail: "expired" }, 401),
    );

    await apiFetch("/v1/users/");

    expect(assignMock).toHaveBeenCalledWith("/connexion");
  });
});
