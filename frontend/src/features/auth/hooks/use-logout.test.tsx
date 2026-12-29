import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useLogout } from "./use-logout";

const navigate = vi.fn();
vi.mock("react-router-dom", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-router-dom")>()),
  useNavigate: () => navigate,
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <MemoryRouter>{children}</MemoryRouter>
);

describe("useLogout", () => {
  beforeEach(() => {
    sessionStorage.setItem("tm.access", "access-token");
    sessionStorage.setItem("tm.refresh", "refresh-token");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    navigate.mockReset();
    sessionStorage.clear();
  });

  it("revokes the refresh token, clears the session and goes to login", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 205 }));
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useLogout(), { wrapper });
    await act(() => result.current.logout());

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/auth/logout");
    expect(init.headers.Authorization).toBe("Bearer access-token");
    expect(JSON.parse(init.body)).toEqual({ refresh: "refresh-token" });
    expect(sessionStorage.getItem("tm.access")).toBeNull();
    expect(navigate).toHaveBeenCalledWith("/connexion", { replace: true });
  });

  it("still logs out locally when the server is unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));

    const { result } = renderHook(() => useLogout(), { wrapper });
    await act(() => result.current.logout());

    expect(sessionStorage.getItem("tm.refresh")).toBeNull();
    expect(navigate).toHaveBeenCalledWith("/connexion", { replace: true });
  });

  it("says why when the session expired for inactivity", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 205 })),
    );

    const { result } = renderHook(() => useLogout(), { wrapper });
    await act(() => result.current.expire());

    expect(sessionStorage.getItem("tm.refresh")).toBeNull();
    expect(navigate).toHaveBeenCalledWith("/connexion", {
      replace: true,
      state: { reason: "idle" },
    });
  });
});
