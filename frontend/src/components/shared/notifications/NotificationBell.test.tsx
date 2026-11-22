import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as api from "./api";
import { NotificationBell } from "./NotificationBell";
import type { AppNotification, NotificationPage } from "./types";

vi.mock("./api");
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const make = (id: string, read: boolean): AppNotification => ({
  id,
  type: "info",
  title: `Titre ${id}`,
  body: `Corps ${id}`,
  payload: {},
  channels: ["in_app"],
  read_at: read ? "2026-10-24T10:00:00Z" : null,
  created_at: "2026-10-24T10:00:00Z",
});

const page = (results: AppNotification[]): NotificationPage => ({
  count: results.length,
  next: null,
  previous: null,
  results,
});

function renderBell() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <NotificationBell />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("NotificationBell", () => {
  it("shows the unread count in the button name", async () => {
    vi.mocked(api.fetchNotifications).mockResolvedValue(
      page([make("1", false), make("2", false)]),
    );
    vi.mocked(api.fetchUnreadCount).mockResolvedValue(2);
    renderBell();

    expect(
      await screen.findByRole("button", { name: "Notifications, 2 non lues" }),
    ).toBeInTheDocument();
  });

  it("has no badge when everything is read", async () => {
    vi.mocked(api.fetchNotifications).mockResolvedValue(
      page([make("1", true)]),
    );
    vi.mocked(api.fetchUnreadCount).mockResolvedValue(0);
    renderBell();

    expect(
      await screen.findByRole("button", { name: "Notifications" }),
    ).toBeInTheDocument();
  });

  it("lists the notifications and marks them all as read", async () => {
    vi.mocked(api.fetchNotifications).mockResolvedValue(
      page([make("1", false), make("2", true)]),
    );
    vi.mocked(api.fetchUnreadCount).mockResolvedValue(1);
    vi.mocked(api.markAllNotificationsRead).mockResolvedValue(1);
    renderBell();

    await userEvent.click(
      await screen.findByRole("button", { name: /Notifications, 1 non lue/ }),
    );
    expect(await screen.findByText("Titre 1")).toBeInTheDocument();
    expect(screen.getByText("Titre 2")).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "Tout marquer comme lu" }),
    );
    await waitFor(() =>
      expect(api.markAllNotificationsRead).toHaveBeenCalledTimes(1),
    );
  });

  it("marks one notification as read when clicked", async () => {
    vi.mocked(api.fetchNotifications).mockResolvedValue(
      page([make("1", false)]),
    );
    vi.mocked(api.fetchUnreadCount).mockResolvedValue(1);
    vi.mocked(api.markNotificationRead).mockResolvedValue(make("1", true));
    renderBell();

    await userEvent.click(
      await screen.findByRole("button", { name: /Notifications, 1 non lue/ }),
    );
    await userEvent.click(await screen.findByText("Titre 1"));
    await waitFor(() => expect(api.markNotificationRead).toHaveBeenCalled());
    expect(vi.mocked(api.markNotificationRead).mock.calls[0][0]).toBe("1");
  });

  it("says when there is nothing to show", async () => {
    vi.mocked(api.fetchNotifications).mockResolvedValue(page([]));
    vi.mocked(api.fetchUnreadCount).mockResolvedValue(0);
    renderBell();

    await userEvent.click(
      await screen.findByRole("button", { name: "Notifications" }),
    );
    expect(await screen.findByText("Aucune notification")).toBeInTheDocument();
  });

  it("shows an error with a retry button", async () => {
    vi.mocked(api.fetchNotifications)
      .mockRejectedValueOnce(new Error("HTTP 500"))
      .mockResolvedValue(page([make("1", true)]));
    vi.mocked(api.fetchUnreadCount).mockResolvedValue(0);
    renderBell();

    await userEvent.click(
      await screen.findByRole("button", { name: "Notifications" }),
    );
    expect(
      await screen.findByText("Impossible de charger les notifications."),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByText("Titre 1")).toBeInTheDocument();
  });

  it("opens the screen a notification is about, and marks it read", async () => {
    const decided = { ...make("1", false), type: "remote_decided" };
    vi.mocked(api.fetchNotifications).mockResolvedValue(page([decided]));
    vi.mocked(api.fetchUnreadCount).mockResolvedValue(1);
    vi.mocked(api.markNotificationRead).mockResolvedValue(make("1", true));
    renderBell();

    await userEvent.click(
      await screen.findByRole("button", { name: /Notifications, 1 non lue/ }),
    );
    const link = await screen.findByRole("link", { name: /Titre 1/ });
    expect(link).toHaveAttribute("href", "/planning");

    await userEvent.click(link);
    await waitFor(() => expect(api.markNotificationRead).toHaveBeenCalled());
  });

  it("stops pretending a read notification is clickable when it leads nowhere", async () => {
    vi.mocked(api.fetchNotifications).mockResolvedValue(
      page([make("1", true)]),
    );
    vi.mocked(api.fetchUnreadCount).mockResolvedValue(0);
    renderBell();

    await userEvent.click(
      await screen.findByRole("button", { name: "Notifications" }),
    );
    expect(await screen.findByText("Titre 1")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Titre 1/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Titre 1/ })).toBeNull();
  });
});
