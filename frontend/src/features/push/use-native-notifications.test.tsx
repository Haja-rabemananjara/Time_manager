import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";

import { useNativeNotifications } from "./use-native-notifications";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));

const shown: { title: string; options?: NotificationOptions }[] = [];

class FakeNotification {
  static permission: NotificationPermission = "granted";
  onclick: (() => void) | null = null;
  constructor(title: string, options?: NotificationOptions) {
    shown.push({ title, options });
  }
  close() {
    /* nothing to close in the test */
  }
}

function reply(body: unknown, ok = true) {
  vi.mocked(apiFetch).mockResolvedValueOnce({
    ok,
    json: async () => body,
  } as unknown as Response);
}

const tick = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

describe("useNativeNotifications", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    shown.length = 0;
    FakeNotification.permission = "granted";
    vi.stubGlobal("Notification", FakeNotification);
    vi.mocked(apiFetch).mockReset();
    vi.mocked(apiFetch).mockResolvedValue({
      ok: true,
      json: async () => ({ results: [] }),
    } as unknown as Response);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("does nothing while disabled", async () => {
    renderHook(() => useNativeNotifications(false));
    await tick(10_000);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("does nothing when the browser has not granted permission", async () => {
    FakeNotification.permission = "default";
    renderHook(() => useNativeNotifications(true));
    await tick(10_000);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("shows only new notifications and refreshes the bell", async () => {
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );

    reply({ results: [{ id: 1, title: "Old", message: "Already there" }] });
    renderHook(() => useNativeNotifications(true), { wrapper });
    await tick(0);
    expect(shown).toHaveLength(0);

    const fresh = { id: 2, title: "New alert", message: "Details" };
    reply({ results: [{ id: 1, title: "Old" }, fresh] });
    await tick(4000);
    expect(shown).toEqual([
      { title: "New alert", options: { body: "Details", tag: "2" } },
    ]);
    expect(invalidate).toHaveBeenCalledTimes(1);

    reply({ results: [{ id: 1, title: "Old" }, fresh] });
    await tick(4000);
    expect(shown).toHaveLength(1);
  });

  it("accepts a plain array and falls back on default texts", async () => {
    reply([{ id: "a", title: "First" }]);
    renderHook(() => useNativeNotifications(true));
    await tick(0);

    reply([{ id: "a" }, { id: "b", body: "Only a body" }]);
    await tick(4000);
    expect(shown).toEqual([
      { title: "Time Manager", options: { body: "Only a body", tag: "b" } },
    ]);
  });

  it("survives a failed request and keeps polling", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new Error("offline"));
    renderHook(() => useNativeNotifications(true));
    await tick(0);

    reply({}, false);
    await tick(4000);
    expect(shown).toHaveLength(0);

    reply({ results: [] });
    await tick(4000);
    expect(apiFetch).toHaveBeenCalledTimes(3);
  });

  it("stops polling when unmounted", async () => {
    const { unmount } = renderHook(() => useNativeNotifications(true));
    await tick(0);
    unmount();
    const calls = vi.mocked(apiFetch).mock.calls.length;
    await tick(10_000);
    expect(vi.mocked(apiFetch).mock.calls.length).toBe(calls);
  });
});
