import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { getMembers } from "@/features/teams/api";

import { useTeamPeople } from "./use-team";

vi.mock("@/features/teams/api", () => ({ getMembers: vi.fn() }));
const mockedMembers = vi.mocked(getMembers);

/** A fresh cache per test, so one test never serves another's members. */
const wrapper = () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client }, children);
};

const member = (id: string, is_active = true) => ({
  id: `m-${id}`,
  joined_at: "2026-01-01",
  left_at: null,
  user: {
    id,
    email: `${id}@primebank.fr`,
    first_name: "Ana",
    last_name: "Lopez",
    role: "employee" as const,
    is_active,
  },
});

describe("useTeamPeople", () => {
  afterEach(() => mockedMembers.mockReset());

  it("asks nothing without a team", () => {
    renderHook(() => useTeamPeople(undefined), { wrapper: wrapper() });
    expect(mockedMembers).not.toHaveBeenCalled();
  });

  it("keeps the active members, without the viewer", async () => {
    mockedMembers.mockResolvedValue([
      member("me"),
      member("ana"),
      member("gone", false),
    ]);
    const { result } = renderHook(() => useTeamPeople("t1", "me"), {
      wrapper: wrapper(),
    });
    await waitFor(() =>
      expect(result.current.data).toEqual([
        {
          id: "ana",
          email: "ana@primebank.fr",
          first_name: "Ana",
          last_name: "Lopez",
          role: "employee",
        },
      ]),
    );
    expect(mockedMembers).toHaveBeenCalledWith("t1");
  });

  it("reports an error", async () => {
    mockedMembers.mockRejectedValue(new Error("HTTP 500"));
    const { result } = renderHook(() => useTeamPeople("t1"), {
      wrapper: wrapper(),
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});
