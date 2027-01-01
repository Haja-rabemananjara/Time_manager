import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type { Role } from "@/features/auth/jwt";
import { apiFetch } from "@/lib/api-client";
import { announceSessionExpired } from "@/lib/session";

import App from "./App";
import { fakeToken } from "./test/fake-token";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// Loading pages ahead could go on after the last test: src/lib/pages.test.ts covers it.
vi.mock("@/lib/pages", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/pages")>()),
  preloadPage: vi.fn(),
  preloadWhenIdle: vi.fn(),
}));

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

const me = {
  id: "u1",
  email: "lauren@primebank.fr",
  first_name: "Lauren",
  last_name: "Ambassa",
  phone: "",
  role: "manager",
  pole: "",
  is_active: true,
  avatar: null,
  date_joined: "2026-10-01T08:00:00Z",
};

/** Fake backend: login, current user, preferences and weather. */
function fakeBackend(url: string) {
  if (url.includes("/auth/login")) {
    return new Response(
      JSON.stringify({ access: fakeToken("manager"), refresh: "refresh" }),
    );
  }
  if (url.includes("/users/me/preferences/")) {
    return new Response(
      JSON.stringify({
        theme: "light",
        font_scale: 100,
        reduce_motion: false,
        wallpaper: "none",
      }),
    );
  }
  if (url.includes("/users/me/")) return new Response(JSON.stringify(me));
  if (url.includes("open-meteo")) {
    return new Response(
      JSON.stringify({
        current: { temperature_2m: 18, weather_code: 1, is_day: 1 },
      }),
    );
  }
  return new Response(null, { status: 404 });
}

function openAt(path: string) {
  window.history.pushState({}, "", path);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>,
  );
}

/**
 * Pages are loaded on demand. Compiling one for the first time can take
 * seconds on a busy machine, which made these routing tests fail at random:
 * load them once here, so each test only measures the routing.
 */
const PAGES = [
  () => import("@/features/home/HomePage"),
  () => import("@/features/clocks/MyClocksPage"),
  () => import("@/features/planning/PlanningPage"),
  () => import("@/features/manager/ManagerPage"),
  () => import("@/features/reports/ReportsPage"),
  () => import("@/features/users/UsersPage"),
  () => import("@/features/audit/AuditPage"),
  () => import("@/features/feedback/FeedbackPage"),
  () => import("@/features/account/AccountPage"),
  () => import("@/features/assistant/AssistantPage"),
  () => import("@/features/settings/SettingsPage"),
  () => import("@/features/teams/pages/TeamsListPage"),
  () => import("@/features/teams/pages/TeamFormPage"),
];

describe("App routes", () => {
  beforeAll(async () => {
    await Promise.all(PAGES.map((load) => load()));
  }, 120_000);

  beforeAll(() => {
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
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) =>
        Promise.resolve(fakeBackend(String(input))),
      ),
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  it("sends a visitor to the login page", async () => {
    openAt("/accueil");
    expect(
      await screen.findByRole("heading", { name: "Connexion" }),
    ).toBeInTheDocument();
  });

  it("opens the dashboard after a successful login", async () => {
    openAt("/connexion");
    await userEvent.type(
      screen.getByLabelText("Adresse e-mail"),
      "lauren@primebank.fr",
    );
    await userEvent.type(
      screen.getByLabelText("Mot de passe"),
      "un-mot-de-passe",
    );
    await userEvent.click(screen.getByRole("button", { name: /Se connecter/ }));
    expect(
      await screen.findByText(/^(Bonjour|Bonsoir), Lauren$/),
    ).toBeInTheDocument();
  });

  it("says on the login page that the session expired", async () => {
    // React Router keeps the navigation state under "usr".
    window.history.pushState({ usr: { reason: "idle" } }, "", "/connexion");
    render(
      <QueryClientProvider client={new QueryClient()}>
        <App />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("note")).toHaveTextContent(
      "Session terminée",
    );
    // An answer that comes late must not erase the explanation.
    act(() => announceSessionExpired());
    expect(screen.getByRole("note")).toBeInTheDocument();
  });

  it("shows the login page without reloading when the session is refused", async () => {
    sessionStorage.setItem("tm.access", fakeToken("manager"));
    openAt("/accueil");
    await screen.findByText(/^(Bonjour|Bonsoir)/);
    // A full reload would lose this mark.
    const mark = Symbol("same page");
    Object.assign(window, { mark });

    vi.mocked(fetch).mockImplementation(
      async () => new Response(null, { status: 401 }),
    );
    await apiFetch("/v1/users/me/");

    expect(
      await screen.findByRole("heading", { name: "Connexion" }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe("/connexion");
    expect(window).toHaveProperty("mark", mark);
  });

  it("forgets the data of the previous session on the login page", async () => {
    window.history.pushState({}, "", "/connexion");
    const client = new QueryClient();
    client.setQueryData(["teams"], ["Support"]);
    render(
      <QueryClientProvider client={client}>
        <App />
      </QueryClientProvider>,
    );
    await screen.findByRole("heading", { name: "Connexion" });
    expect(client.getQueryData(["teams"])).toBeUndefined();
  });

  it("skips the login page when already signed in", async () => {
    sessionStorage.setItem("tm.access", fakeToken("manager"));
    openAt("/connexion");
    expect(
      await screen.findByRole("link", { name: /Tableau de bord/ }),
    ).toBeInTheDocument();
  });

  it("lets a manager open the team space", async () => {
    sessionStorage.setItem("tm.access", fakeToken("manager"));
    openAt("/manager");
    expect(
      await screen.findByRole("heading", { level: 1 }, { timeout: 15000 }),
    ).toBeInTheDocument();
  });

  it("keeps a manager out of the users page", async () => {
    sessionStorage.setItem("tm.access", fakeToken("manager"));
    openAt("/utilisateurs");
    expect(await screen.findByText(/^(Bonjour|Bonsoir)/)).toBeInTheDocument();
    expect(window.location.pathname).toBe("/accueil");
  });

  it.each<Role>(["employee", "manager"])(
    "keeps a %s out of the audit page",
    async (role) => {
      sessionStorage.setItem("tm.access", fakeToken(role));
      openAt("/audit");
      expect(await screen.findByText(/^(Bonjour|Bonsoir)/)).toBeInTheDocument();
      expect(window.location.pathname).toBe("/accueil");
    },
  );

  it.each<Role>(["employee", "manager"])(
    "keeps a %s out of the feedback page",
    async (role) => {
      sessionStorage.setItem("tm.access", fakeToken(role));
      openAt("/feedback");
      expect(await screen.findByText(/^(Bonjour|Bonsoir)/)).toBeInTheDocument();
      expect(window.location.pathname).toBe("/accueil");
    },
  );

  it("keeps an admin out of the team page", async () => {
    sessionStorage.setItem("tm.access", fakeToken("admin"));
    openAt("/manager");
    expect(await screen.findByText(/^(Bonjour|Bonsoir)/)).toBeInTheDocument();
    expect(window.location.pathname).toBe("/accueil");
  });

  it.each<[string, Role]>([
    ["/pointages", "employee"],
    ["/planning", "employee"],
    ["/profil", "employee"],
    ["/rapports", "manager"],
    ["/equipes", "admin"],
    ["/equipes/nouvelle", "admin"],
    ["/equipes/t1/modifier", "admin"],
    ["/utilisateurs", "admin"],
    ["/audit", "admin"],
    ["/feedback", "admin"],
  ])("loads %s for a %s and stays there", async (path, role) => {
    sessionStorage.setItem("tm.access", fakeToken(role));
    openAt(path);
    await waitFor(() =>
      expect(
        screen.queryByText(/Chargement de la page/),
      ).not.toBeInTheDocument(),
    );
    expect(window.location.pathname).toBe(path);
  });
});
