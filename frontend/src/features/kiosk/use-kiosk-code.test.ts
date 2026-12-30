import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fetchKioskCode, KioskRevoked } from "./api";
import { RETRY_MS, useKioskCode } from "./use-kiosk-code";

vi.mock("./api", async (original) => ({
  ...(await original<typeof import("./api")>()),
  fetchKioskCode: vi.fn(),
}));
const mockedFetch = vi.mocked(fetchKioskCode);

const flush = () => act(async () => {});

describe("useKioskCode", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockedFetch.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it("shows the code, then fetches the next one when it expires", async () => {
    mockedFetch
      .mockResolvedValueOnce({ code: "111111", expires_in: 10, kiosk: "A" })
      .mockResolvedValueOnce({ code: "222222", expires_in: 30, kiosk: "A" });
    const { result } = renderHook(() => useKioskCode("key"));
    expect(result.current.status).toBe("loading");

    await flush();
    expect(result.current).toMatchObject({ data: { code: "111111" } });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_500);
    });
    expect(result.current).toMatchObject({ data: { code: "222222" } });
    expect(mockedFetch).toHaveBeenCalledWith("key");
  });

  it("tries again a few seconds after losing the network", async () => {
    mockedFetch
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ code: "333333", expires_in: 30, kiosk: "A" });
    const { result } = renderHook(() => useKioskCode("key"));

    await flush();
    expect(result.current.status).toBe("offline");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(RETRY_MS);
    });
    expect(result.current).toMatchObject({ data: { code: "333333" } });
  });

  it("stops asking once the key is refused", async () => {
    mockedFetch.mockRejectedValue(new KioskRevoked());
    const { result } = renderHook(() => useKioskCode("old"));

    await flush();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });

    expect(result.current.status).toBe("revoked");
    expect(mockedFetch).toHaveBeenCalledTimes(1);
  });

  it("ignores an answer that arrives after the screen is gone", async () => {
    let answer!: (value: never) => void;
    mockedFetch.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { result, unmount } = renderHook(() => useKioskCode("key"));

    unmount();
    await act(async () => answer({} as never));

    expect(result.current.status).toBe("loading");
  });

  it("ignores a failure that arrives after the screen is gone", async () => {
    let fail!: (error: Error) => void;
    mockedFetch.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    const { result, unmount } = renderHook(() => useKioskCode("key"));

    unmount();
    await act(async () => fail(new Error("late")));

    expect(result.current.status).toBe("loading");
  });
});
