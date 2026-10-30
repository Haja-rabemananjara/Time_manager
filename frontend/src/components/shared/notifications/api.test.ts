import { afterEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";

import {
  fetchNotifications,
  fetchUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
} from "./api";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

describe("notifications api", () => {
  afterEach(() => mockedFetch.mockReset());

  it("loads the latest page of notifications", async () => {
    const page = { count: 1, next: null, previous: null, results: [] };
    mockedFetch.mockResolvedValue(json(page));
    await expect(fetchNotifications()).resolves.toEqual(page);
    expect(mockedFetch).toHaveBeenCalledWith("/v1/notifications?page_size=20");
  });

  it("counts the unread notifications", async () => {
    mockedFetch.mockResolvedValue(json({ count: 3, results: [] }));
    await expect(fetchUnreadCount()).resolves.toBe(3);
    expect(mockedFetch).toHaveBeenCalledWith(
      "/v1/notifications?unread=true&page_size=1",
    );
  });

  it("marks one notification, then all of them, as read", async () => {
    mockedFetch.mockResolvedValueOnce(json({ id: "n1" }));
    await expect(markNotificationRead("n1")).resolves.toEqual({ id: "n1" });
    expect(mockedFetch).toHaveBeenLastCalledWith("/v1/notifications/n1/read", {
      method: "PATCH",
    });

    mockedFetch.mockResolvedValueOnce(json({ updated: 4 }));
    await expect(markAllNotificationsRead()).resolves.toBe(4);
    expect(mockedFetch).toHaveBeenLastCalledWith(
      "/v1/notifications/mark-all-read",
      { method: "POST" },
    );
  });

  it("fails when the server answers with an error", async () => {
    mockedFetch.mockResolvedValue(json({}, 500));
    await expect(fetchNotifications()).rejects.toThrow("HTTP 500");
  });
});
