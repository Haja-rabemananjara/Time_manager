import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchAll } from "../api";
import { useTeam } from "./use-team";

vi.mock("../api", () => ({ fetchAll: vi.fn() }));
const mockedFetch = vi.mocked(fetchAll);

const person = (id: string, is_active = true) => ({
  id,
  email: `${id}@primebank.fr`,
  first_name: "Ana",
  last_name: "Lopez",
  role: "employee",
  is_active,
});

describe("useTeam", () => {
  afterEach(() => mockedFetch.mockReset());

  it("loads nothing while disabled", () => {
    const { result } = renderHook(() => useTeam(false));
    expect(result.current.state).toEqual({ status: "idle" });
    expect(mockedFetch).not.toHaveBeenCalled();
  });

  it("keeps the active people, without the viewer", async () => {
    mockedFetch.mockResolvedValue([
      person("me"),
      person("ana"),
      person("gone", false),
    ]);
    const { result } = renderHook(() => useTeam(true, "me"));
    expect(result.current.state).toEqual({ status: "loading" });
    await waitFor(() =>
      expect(result.current.state).toEqual({
        status: "ready",
        people: [
          {
            id: "ana",
            email: "ana@primebank.fr",
            first_name: "Ana",
            last_name: "Lopez",
            role: "employee",
          },
        ],
      }),
    );
  });

  it("reports an error, then loads again on reload", async () => {
    mockedFetch.mockRejectedValueOnce(new Error("HTTP 500"));
    const { result } = renderHook(() => useTeam(true));
    await waitFor(() =>
      expect(result.current.state).toEqual({ status: "error" }),
    );

    mockedFetch.mockResolvedValueOnce([]);
    act(() => result.current.reload());
    await waitFor(() =>
      expect(result.current.state).toEqual({ status: "ready", people: [] }),
    );
  });

  it("ignores an answer that arrives after the unmount", async () => {
    let finish: (users: never[]) => void = () => {};
    mockedFetch.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { result, unmount } = renderHook(() => useTeam(true));
    unmount();
    await act(async () => finish([]));
    expect(result.current.state).toEqual({ status: "loading" });
  });
});
