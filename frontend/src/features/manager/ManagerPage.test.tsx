import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { toast } from "sonner";

import { apiFetch } from "@/lib/api-client";
import { fakeToken } from "@/test/fake-token";

import { ManagerPage } from "./ManagerPage";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const mockedFetch = vi.mocked(apiFetch);

const lucas = {
  id: "u2",
  email: "l@pb.fr",
  first_name: "Lucas",
  last_name: "Martin",
};
const ines = {
  id: "u3",
  email: "i@pb.fr",
  first_name: "Inès",
  last_name: "Benali",
};

const page = <T,>(results: T[]) => ({
  count: results.length,
  next: null,
  previous: null,
  results,
});

const member = (user: typeof lucas, total_hours: number) => ({
  user,
  total_hours,
  daily_avg: 0,
  weekly_avg: 0,
  late_count: 0,
  due_hours: 35,
  gap_hours: Number((total_hours - 35).toFixed(1)),
});

const alert = (
  user: typeof lucas,
  kind: string,
  severity: string,
  title: string,
) => ({
  kind,
  severity,
  user,
  title,
  detail: `${user.first_name} ${user.last_name} : détail.`,
  period_start: "2026-10-12",
  period_end: "2026-10-18",
  measured: null,
  limit: null,
});

const slot = (
  user: typeof lucas,
  date: string,
  work_mode: string,
  remote_status: string,
) => ({
  id: `${user.id}-${date}`,
  user,
  date,
  planned_start: "09:00:00",
  planned_end: "17:00:00",
  type: "work",
  work_mode,
  remote_status,
  created_by: "u1",
  created_at: "",
  updated_at: "",
});

type Routes = {
  teams?: unknown;
  teamsStatus?: number;
  decision?: { status: number; body: unknown };
};

function backend({
  teams = page([
    { id: "t1", name: "Support", manager: { id: "u1" }, member_count: 2 },
  ]),
  teamsStatus = 200,
  decision = { status: 200, body: {} },
}: Routes = {}) {
  mockedFetch.mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/remote/") && init?.method === "PATCH") {
      return new Response(JSON.stringify(decision.body), {
        status: decision.status,
      });
    }
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status });
    if (url.includes("/members/")) return json([]);
    if (url.startsWith("/v1/teams/")) return json(teams, teamsStatus);
    if (url.startsWith("/v1/reports/team/t1/")) {
      const today = url.includes("from=2026-10-22&to=2026-10-22");
      return json({
        team: { id: "t1", name: "Support" },
        date_from: "",
        date_to: "",
        daily_avg: 7.5,
        weekly_avg: 37.5,
        per_member: today
          ? [member(lucas, 0), member(ines, 0)]
          : [member(lucas, 40), member(ines, 0)],
      });
    }
    if (url.startsWith("/v1/reports/alerts/")) {
      return json({
        target: "team:t1",
        date_from: "",
        date_to: "",
        alerts: [
          alert(ines, "no_clock", "danger", "Aucun pointage"),
          alert(
            lucas,
            "over_contract",
            "warning",
            "Heures supplémentaires élevées",
          ),
        ],
      });
    }
    if (url.startsWith("/v1/reports/global/")) {
      return json({
        target: "team:t1",
        date_from: "",
        date_to: "",
        kpis: [
          {
            key: "punctuality",
            label: "Taux de ponctualité",
            value: 90,
            unit: "%",
            trend: "up",
          },
        ],
      });
    }
    if (url.startsWith("/v1/schedules/")) {
      return json(
        page([
          slot(lucas, "2026-10-22", "office", ""),
          slot(ines, "2026-10-23", "remote", "pending"),
        ]),
      );
    }
    if (url.startsWith("/v1/absences/")) return json(page([]));
    if (url.startsWith("/v1/contracts/")) {
      return json(
        page(
          [lucas, ines].map((user) => ({
            id: `c-${user.id}`,
            user,
            weekly_hours: "35.00",
            start_date: "2026-01-01",
            end_date: null,
          })),
        ),
      );
    }
    return json({}, 404);
  });
}

function renderPage(path = "/manager") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <ManagerPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ManagerPage", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 22, 13, 10));
    sessionStorage.setItem(
      "tm.access",
      fakeToken("manager", "m@pb.fr", { user_id: "u1" }),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    mockedFetch.mockReset();
    sessionStorage.clear();
  });

  it("shows today, the pending requests and last week's figures", async () => {
    backend();
    renderPage();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Mon équipe" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("Sur site · 09:00 - 17:00"),
    ).toBeInTheDocument();
    expect(screen.getByText("Rien de prévu")).toBeInTheDocument();
    expect(
      screen.getByText(/vendredi 23 octobre : journée à distance/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Accepter le télétravail de Inès Benali",
      }),
    ).toBeEnabled();

    expect(
      await screen.findByRole("heading", { name: "Taux de ponctualité" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("Aucun pointage")).toBeInTheDocument();
    expect(
      screen.getByText("Heures supplémentaires élevées"),
    ).toBeInTheDocument();
    expect(mockedFetch).toHaveBeenCalledWith(
      "/v1/reports/team/t1/?from=2026-10-12&to=2026-10-18",
    );
    expect(mockedFetch).not.toHaveBeenCalledWith(
      expect.stringContaining("/v1/contracts/"),
    );
  });

  it("reloads every figure when the period changes", async () => {
    backend();
    renderPage();
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: /^Période/ }));
    await user.click(await screen.findByRole("button", { name: "Ce mois" }));

    await waitFor(() =>
      expect(mockedFetch).toHaveBeenCalledWith(
        "/v1/reports/team/t1/?from=2026-10-01&to=2026-10-22",
      ),
    );
    expect(mockedFetch).toHaveBeenCalledWith(
      "/v1/reports/global/?from=2026-10-01&to=2026-10-22&target=team%3At1",
    );
  });

  it("tells a manager without team to ask an administrator", async () => {
    backend({ teams: page([]) });
    renderPage();
    expect(
      await screen.findByText("Vous ne gérez encore aucune équipe"),
    ).toBeInTheDocument();
    expect(screen.getByText(/un administrateur doit/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Créer une équipe" }),
    ).not.toBeInTheDocument();
  });

  it("offers a retry when the teams cannot be loaded", async () => {
    backend({ teamsStatus: 500 });
    renderPage();
    expect(
      await screen.findByText("Vos équipes n'ont pas pu être chargées."),
    ).toBeInTheDocument();
    backend();
    await userEvent.click(screen.getByRole("button", { name: /Réessayer/ }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Mon équipe" }),
    ).toBeInTheDocument();
  });
  it("switches to the management of the manager's teams", async () => {
    backend();
    renderPage();
    const user = userEvent.setup();

    await user.click(screen.getByRole("link", { name: "Gestion de l'équipe" }));

    expect(
      await screen.findByRole("button", { name: /Support/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Gestion de l'équipe", { selector: "p" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Gestion de l'équipe" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("opens on the management view from its address", async () => {
    backend();
    renderPage("/manager?vue=gestion");

    expect(
      await screen.findByRole("searchbox", { name: /Rechercher une équipe/ }),
    ).toBeInTheDocument();
  });

  it("approves a remote-work request from all pending ones", async () => {
    backend();
    renderPage();
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole("button", {
        name: "Accepter le télétravail de Inès Benali",
      }),
    );

    await waitFor(() =>
      expect(mockedFetch).toHaveBeenCalledWith(
        "/v1/schedules/u3-2026-10-23/remote/",
        { method: "PATCH", body: JSON.stringify({ status: "approved" }) },
      ),
    );
    expect(toast.success).toHaveBeenCalledWith(
      "Télétravail accepté pour Inès Benali",
    );
    // The window starts today: no more reading every pending request ever.
    expect(mockedFetch).toHaveBeenCalledWith(
      expect.stringContaining("remote_status=pending&date_from=2026-10-22"),
    );
  });

  it("rejects a remote-work request", async () => {
    backend();
    renderPage();
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole("button", {
        name: "Refuser le télétravail de Inès Benali",
      }),
    );

    await waitFor(() =>
      expect(mockedFetch).toHaveBeenCalledWith(
        "/v1/schedules/u3-2026-10-23/remote/",
        { method: "PATCH", body: JSON.stringify({ status: "rejected" }) },
      ),
    );
  });

  it("shows the API message when the request was already answered", async () => {
    backend({
      decision: {
        status: 400,
        body: { error: { code: "invalid", message: "Demande déjà traitée." } },
      },
    });
    renderPage();
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole("button", {
        name: "Accepter le télétravail de Inès Benali",
      }),
    );

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Demande déjà traitée."),
    );
  });

  it("says so on a weekend instead of listing everybody as free", async () => {
    vi.setSystemTime(new Date(2026, 9, 24, 10, 0)); // samedi 24 octobre 2026
    backend();
    renderPage();

    expect(
      await screen.findByText("Pas de journée travaillée aujourd'hui."),
    ).toBeInTheDocument();
    expect(screen.getByText("Week-end")).toBeInTheDocument();
    expect(screen.queryByText("Rien de prévu")).toBeNull();
  });
});
