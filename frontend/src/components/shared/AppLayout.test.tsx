import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { Role } from "@/features/auth/jwt";
import { fakeToken } from "@/test/fake-token";

import { AppLayout } from "./AppLayout";
import { initialsFromEmail, titleForPath } from "./nav-config";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/components/shared/notifications/api", () => ({
  fetchNotifications: vi.fn().mockResolvedValue({
    count: 0,
    next: null,
    previous: null,
    results: [],
  }),
  fetchUnreadCount: vi.fn().mockResolvedValue(0),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
}));

// Loading pages ahead could go on after the last test: src/lib/pages.test.ts covers it.
vi.mock("@/lib/pages", () => ({
  preloadPage: vi.fn(),
  preloadWhenIdle: vi.fn(),
}));

function renderLayout(role?: Role, path = "/accueil") {
  if (role) {
    sessionStorage.setItem(
      "tm.access",
      fakeToken(role, "marie.dupont@primebank.fr"),
    );
  }
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/connexion" element={<p>Page de connexion</p>} />
          <Route element={<AppLayout />}>
            <Route path="/accueil" element={<p>Contenu accueil</p>} />
            <Route path="/manager" element={<p>Contenu équipe</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("AppLayout", () => {
  beforeAll(() => {
    // jsdom has no matchMedia; the toast container (sonner) needs it.
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockReturnValue({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    );
  });

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it("sends a visitor without token to the login page", () => {
    renderLayout();
    expect(screen.getByText("Page de connexion")).toBeInTheDocument();
  });

  it("shows the page, its title and the user", () => {
    renderLayout("employee");
    expect(screen.getByText("Contenu accueil")).toBeInTheDocument();
    const nav = screen.getByRole("navigation", {
      name: "Navigation principale",
    });
    expect(
      within(nav).getByRole("link", { name: "Tableau de bord" }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      screen.getAllByText("marie.dupont@primebank.fr").length,
    ).toBeGreaterThan(0);
  });

  it("shows the name and initials of the profile, not of the e-mail", async () => {
    const me = { id: 7, first_name: "Léa", last_name: "Durand" };
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (url) =>
        String(url).includes("/v1/users/me/")
          ? new Response(JSON.stringify(me), { status: 200 })
          : new Response("{}", { status: 404 }),
      );
    sessionStorage.setItem(
      "tm.access",
      fakeToken("employee", "user.demo.001@primebank.fr", { user_id: "7" }),
    );
    renderLayout();

    expect((await screen.findAllByText("Léa Durand")).length).toBeGreaterThan(
      0,
    );
    expect(screen.getAllByText("LD").length).toBeGreaterThan(0);
    expect(screen.queryByText("UD")).not.toBeInTheDocument();
    fetchMock.mockRestore();
  });

  it("keeps the e-mail when the profile belongs to someone else", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(
        async () =>
          new Response(
            JSON.stringify({ id: 8, first_name: "Hugo", last_name: "Garcia" }),
            { status: 200 },
          ),
      );
    sessionStorage.setItem(
      "tm.access",
      fakeToken("employee", "user.demo.001@primebank.fr", { user_id: "7" }),
    );
    renderLayout();

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.queryByText("Hugo Garcia")).not.toBeInTheDocument();
    expect(screen.getAllByText("UD").length).toBeGreaterThan(0);
    fetchMock.mockRestore();
  });

  it("hides the management section from employees", () => {
    renderLayout("employee");
    expect(screen.queryByText("Mon équipe")).not.toBeInTheDocument();
  });

  it("shows the team page, not the users page, to managers", () => {
    renderLayout("manager", "/manager");
    const nav = screen.getByRole("navigation", {
      name: "Navigation principale",
    });
    expect(
      within(nav).getByRole("link", { name: "Mon équipe" }),
    ).toBeInTheDocument();
    expect(
      within(nav).queryByRole("link", { name: "Utilisateurs" }),
    ).not.toBeInTheDocument();
    // Team management is a tab of "Mon équipe" for managers.
    expect(
      within(nav).queryByRole("link", { name: "Équipes" }),
    ).not.toBeInTheDocument();
  });

  it("shows the users page, not the team page, to admins", () => {
    renderLayout("admin");
    const nav = screen.getByRole("navigation", {
      name: "Navigation principale",
    });
    expect(
      within(nav).getByRole("link", { name: "Utilisateurs" }),
    ).toBeInTheDocument();
    expect(
      within(nav).queryByRole("link", { name: "Mon équipe" }),
    ).not.toBeInTheDocument();
  });

  it("shows the feedback in the sidebar to admins only", () => {
    const entry = () =>
      within(
        screen.getByRole("navigation", { name: "Navigation principale" }),
      ).queryByRole("link", { name: "Feedback" });

    renderLayout("admin");
    expect(entry()).toHaveAttribute("href", "/feedback");
    cleanup();

    renderLayout("manager");
    expect(entry()).not.toBeInTheDocument();
    cleanup();

    renderLayout("employee");
    expect(entry()).not.toBeInTheDocument();
  });

  it("shows the audit log in the sidebar to admins only", () => {
    const entry = () =>
      within(
        screen.getByRole("navigation", { name: "Navigation principale" }),
      ).queryByRole("link", { name: "Journal d'audit" });

    renderLayout("admin");
    expect(entry()).toHaveAttribute("href", "/audit");
    cleanup();

    renderLayout("manager");
    expect(entry()).not.toBeInTheDocument();
    cleanup();

    renderLayout("employee");
    expect(entry()).not.toBeInTheDocument();
  });

  it("links to the clocks page", () => {
    renderLayout("employee");
    expect(screen.getByRole("link", { name: "Mes pointages" })).toHaveAttribute(
      "href",
      "/pointages",
    );
  });

  it("opens the account menu with a logout action", async () => {
    renderLayout("admin");
    await userEvent.click(
      screen.getByRole("button", { name: "Menu du compte" }),
    );
    expect(
      await screen.findByRole("menuitem", { name: /Se déconnecter/ }),
    ).toBeInTheDocument();
  });
});

describe("nav helpers", () => {
  it("opens the phone menu and closes it after a click on a link", async () => {
    renderLayout("employee");
    await userEvent.click(
      screen.getByRole("button", { name: "Ouvrir le menu" }),
    );
    const menu = await screen.findByRole("dialog");
    await userEvent.click(within(menu).getAllByRole("link")[0]);
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("builds initials from an email", () => {
    expect(initialsFromEmail("marie.dupont@primebank.fr")).toBe("MD");
    expect(initialsFromEmail("admin@admin.com")).toBe("AD");
  });

  it("finds the title of a page", () => {
    expect(titleForPath("/manager")).toBe("Mon équipe");
    expect(titleForPath("/inconnu")).toBe("PrimeBank");
  });
});
