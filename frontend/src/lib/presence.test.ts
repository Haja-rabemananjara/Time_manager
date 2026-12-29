import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";

import {
  refreshPresence,
  startPresencePolling,
  stopPresencePolling,
  usePresence,
  type Presence,
} from "./presence";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

const ANA: Presence = {
  user_id: "u1",
  status: "remote",
  label: "En télétravail",
  detail: "Pointé en télétravail à 9h05",
};

const answer = (rows: Presence[]) =>
  mockedFetch.mockImplementation(
    async () => new Response(JSON.stringify(rows)),
  );

describe("presence", () => {
  beforeEach(() => mockedFetch.mockReset());
  afterEach(() => {
    vi.useRealTimers();
    act(() => stopPresencePolling());
  });

  it("gives each person their presence once fetched", async () => {
    answer([ANA]);
    const { result } = renderHook(() => usePresence("u1"));
    expect(result.current).toBeUndefined();

    await act(() => refreshPresence());

    expect(result.current).toEqual(ANA);
    expect(mockedFetch).toHaveBeenCalledWith("/v1/presence");
  });

  it("knows nobody without an id", async () => {
    answer([ANA]);
    await act(() => refreshPresence());
    const { result } = renderHook(() => usePresence(undefined));
    expect(result.current).toBeUndefined();
  });

  it("keeps the last dots when the server fails or answers garbage", async () => {
    answer([ANA]);
    await act(() => refreshPresence());
    const { result } = renderHook(() => usePresence("u1"));

    mockedFetch.mockImplementation(
      async () => new Response(null, { status: 500 }),
    );
    await act(() => refreshPresence());
    // An unreadable answer takes the same path as an unreachable server.
    mockedFetch.mockImplementation(async () => new Response("<html>"));
    await act(() => refreshPresence());

    expect(result.current).toEqual(ANA);
  });

  it("refreshes every minute and starts only once", async () => {
    vi.useFakeTimers();
    answer([ANA]);

    startPresencePolling();
    startPresencePolling();
    expect(mockedFetch).toHaveBeenCalledTimes(1);

    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(mockedFetch).toHaveBeenCalledTimes(2);
  });

  it("stops and forgets the dots when the last one leaves the screen", async () => {
    answer([ANA]);
    startPresencePolling();
    const { result, unmount } = renderHook(() => usePresence("u1"));
    await act(() => refreshPresence());
    expect(result.current).toEqual(ANA);

    unmount();

    const { result: later } = renderHook(() => usePresence("u1"));
    expect(later.current).toBeUndefined();
  });
});
