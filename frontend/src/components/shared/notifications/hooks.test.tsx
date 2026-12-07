import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as api from "./api";
import { NOTIFICATIONS_REFETCH_MS, useUnreadCount } from "./hooks";

vi.mock("./api");

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("notification polling", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.resetAllMocks();
  });

  it("polls every 60 seconds", () => {
    expect(NOTIFICATIONS_REFETCH_MS).toBe(60_000);
  });

  it("shows a new notification count within a minute, without a refresh", async () => {
    vi.mocked(api.fetchUnreadCount)
      .mockResolvedValueOnce(0)
      .mockResolvedValue(1);

    const { result } = renderHook(() => useUnreadCount(), { wrapper });
    await waitFor(() => expect(result.current.data).toBe(0));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTIFICATIONS_REFETCH_MS);
    });

    await waitFor(() => expect(result.current.data).toBe(1));
    expect(api.fetchUnreadCount).toHaveBeenCalledTimes(2);
  });
});
