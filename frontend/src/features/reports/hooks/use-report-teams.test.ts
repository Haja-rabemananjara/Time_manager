import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { TokenClaims } from "@/features/auth/jwt";
import { apiFetch } from "@/lib/api-client";

import { useReportTeams } from "./use-report-teams";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

const TEAMS = {
  count: 2,
  next: null,
  previous: null,
  results: [
    { id: "t1", name: "Support", manager: { id: "u1" } },
    { id: "t2", name: "Finance", manager: { id: "u9" } },
  ],
};

const claims = (role: string) =>
  ({ email: "a@primebank.fr", role, exp: 0, user_id: "u1" }) as TokenClaims;

describe("useReportTeams", () => {
  beforeEach(() => {
    mockedFetch.mockReset();
    mockedFetch.mockImplementation(
      async () => new Response(JSON.stringify(TEAMS)),
    );
  });

  it("gives a manager only the teams they manage", async () => {
    const { result } = renderHook(() => useReportTeams(claims("manager")));
    await waitFor(() =>
      expect(result.current).toEqual([{ id: "t1", name: "Support" }]),
    );
    expect(mockedFetch).toHaveBeenCalledWith("/v1/teams/");
  });

  it("gives an admin every team", async () => {
    const { result } = renderHook(() => useReportTeams(claims("admin")));
    await waitFor(() => expect(result.current).toHaveLength(2));
  });

  it("asks nothing for an employee", () => {
    const { result } = renderHook(() => useReportTeams(claims("employee")));
    expect(result.current).toEqual([]);
    expect(mockedFetch).not.toHaveBeenCalled();
  });

  it("keeps an empty list when the request fails", async () => {
    mockedFetch.mockImplementation(
      async () => new Response(null, { status: 500 }),
    );
    const { result } = renderHook(() => useReportTeams(claims("admin")));
    await waitFor(() => expect(mockedFetch).toHaveBeenCalled());
    expect(result.current).toEqual([]);
  });
});
