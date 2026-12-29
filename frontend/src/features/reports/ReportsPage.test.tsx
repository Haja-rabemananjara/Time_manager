import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render as renderDom,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";

import { periodLabel, periodRange } from "./period";
import { ReportsPage } from "./ReportsPage";
import type { GlobalReport } from "./types";

/** A fresh cache per render: no test inherits another one's team. */
const render = (ui: ReactNode) =>
  renderDom(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      {ui}
    </QueryClientProvider>,
  );

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const auth = vi.hoisted(() => ({ role: "employee" }));
vi.mock("@/features/auth/token-storage", () => ({
  getCurrentUser: () => ({
    email: "marie.dupont@primebank.fr",
    role: auth.role,
    exp: 0,
    user_id: "u1",
  }),
}));

const mockedFetch = vi.mocked(apiFetch);

const REPORT: GlobalReport = {
  target: "user:u1",
  date_from: "2026-10-01",
  date_to: "2026-10-22",
  compare: "previous",
  compare_from: "2026-09-09",
  compare_to: "2026-09-30",
  kpis: [
    {
      key: "punctuality",
      label: "Taux de ponctualité",
      value: 94,
      unit: "%",
      previous: 90,
      trend: "up",
    },
    {
      key: "added_later",
      label: "Indicateur ajouté côté back",
      value: 3,
      unit: "j",
      previous: null,
      trend: "flat",
    },
  ],
};

function respond(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
}

describe("ReportsPage", () => {
  beforeEach(() => {
    mockedFetch.mockReset();
    auth.role = "employee";
  });

  it("renders one card per KPI returned by the API", async () => {
    mockedFetch.mockImplementation(() => respond(REPORT));
    render(<ReportsPage />);

    expect(
      await screen.findByRole("heading", { name: "Taux de ponctualité" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Indicateur ajouté côté back" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("article")).toHaveLength(2);
  });

  it("requests the current month for the user by default", async () => {
    mockedFetch.mockImplementation(() => respond(REPORT));
    render(<ReportsPage />);
    await screen.findAllByRole("article");

    expect(mockedFetch).toHaveBeenCalledTimes(1);
    const [path] = mockedFetch.mock.calls[0];
    expect(path).toMatch(/^\/v1\/reports\/global\/\?from=\d{4}-\d{2}-01&to=/);
    expect(path).not.toContain("target=");
  });

  it("shows each KPI's value over the compared period", async () => {
    mockedFetch.mockImplementation(() => respond(REPORT));
    render(<ReportsPage />);

    expect(
      await screen.findByText("Période précédente : 90 %"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Période précédente : pas de données"),
    ).toBeInTheDocument();
  });

  it("browses back to the previous month, then forward again", async () => {
    mockedFetch.mockImplementation(() => respond(REPORT));
    render(<ReportsPage />);
    await screen.findAllByRole("article");
    const next = screen.getByRole("button", { name: "Avancer d'une période" });
    expect(next).toBeDisabled();

    fireEvent.click(
      screen.getByRole("button", { name: "Remonter d'une période" }),
    );

    const before = periodRange("month", undefined, 1);
    await waitFor(() =>
      expect(String(mockedFetch.mock.lastCall?.[0])).toContain(
        `from=${before.from}&to=${before.to}`,
      ),
    );
    expect(next).toBeEnabled();
    fireEvent.click(next);
    await waitFor(() => expect(next).toBeDisabled());
  });

  it("compares with the same period a year before", async () => {
    mockedFetch.mockImplementation(() => respond(REPORT));
    render(<ReportsPage />);
    await screen.findAllByRole("article");

    const compare = screen.getByRole("group", { name: "Comparer à" });
    fireEvent.click(
      within(compare).getByRole("button", { name: "Année précédente" }),
    );

    await waitFor(() =>
      expect(String(mockedFetch.mock.lastCall?.[0])).toContain("compare=year"),
    );
    expect(
      await screen.findByText("Même période N-1 : 90 %"),
    ).toBeInTheDocument();
  });

  it("compares with any past month chosen in the list", async () => {
    // jsdom lacks these, the Radix select uses them (as in PlanningPage tests).
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.scrollIntoView = () => {};
    mockedFetch.mockImplementation(() => respond(REPORT));
    render(<ReportsPage />);
    await screen.findAllByRole("article");

    const compare = screen.getByRole("group", { name: "Comparer à" });
    fireEvent.click(
      within(compare).getByRole("button", { name: "Autre période" }),
    );
    await userEvent.click(
      screen.getByRole("combobox", { name: "Période de comparaison" }),
    );
    const chosen = periodRange("month", undefined, 3);
    const label = periodLabel("month", chosen.from);
    await userEvent.click(await screen.findByRole("option", { name: label }));

    await waitFor(() =>
      expect(String(mockedFetch.mock.lastCall?.[0])).toContain(
        `compare=custom&compare_from=${chosen.from}&compare_to=${chosen.to}`,
      ),
    );
    expect(await screen.findByText(`${label} : 90 %`)).toBeInTheDocument();
  });

  it("loads twelve months of KPIs when the monthly view is opened", async () => {
    mockedFetch.mockImplementation((path) =>
      String(path).startsWith("/v1/reports/history/")
        ? respond({ ...REPORT, months: [] })
        : respond(REPORT),
    );
    render(<ReportsPage />);
    await screen.findAllByRole("article");
    const views = screen.getByRole("group", { name: "Vue de la comparaison" });

    fireEvent.click(within(views).getByRole("button", { name: "Par mois" }));

    await waitFor(() =>
      expect(String(mockedFetch.mock.lastCall?.[0])).toMatch(
        /^\/v1\/reports\/history\/\?from=\d{4}-\d{2}-01&to=/,
      ),
    );
  });

  it("shows an error with a retry button", async () => {
    mockedFetch
      .mockImplementationOnce(() => respond({ detail: "boom" }, 500))
      .mockImplementation(() => respond(REPORT));
    render(<ReportsPage />);

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /réessayer/i }));

    expect(
      await screen.findByRole("heading", { name: "Taux de ponctualité" }),
    ).toBeInTheDocument();
  });

  it("shows an empty state when the API sends no KPI", async () => {
    mockedFetch.mockImplementation(() => respond({ ...REPORT, kpis: [] }));
    render(<ReportsPage />);

    expect(
      await screen.findByText("Aucun indicateur disponible pour le moment."),
    ).toBeInTheDocument();
  });
  it("asks for another period when a period button is pressed", async () => {
    mockedFetch.mockImplementation(() => respond(REPORT));
    render(<ReportsPage />);
    await screen.findAllByRole("article");

    const periods = screen.getByRole("group", { name: "Période" });
    fireEvent.click(within(periods).getByRole("button", { name: "Année" }));

    await waitFor(() =>
      expect(String(mockedFetch.mock.lastCall?.[0])).toMatch(
        /from=\d{4}-01-01&/,
      ),
    );
  });

  it("offers a team scope to a manager", async () => {
    auth.role = "manager";
    mockedFetch.mockImplementation((path) =>
      String(path).startsWith("/v1/teams/")
        ? respond({
            count: 1,
            next: null,
            previous: null,
            results: [{ id: "t1", name: "Support", manager: { id: "u1" } }],
          })
        : respond(REPORT),
    );
    render(<ReportsPage />);

    expect(
      await screen.findByRole("combobox", { name: "Périmètre" }),
    ).toBeInTheDocument();
    expect(mockedFetch).toHaveBeenCalledWith("/v1/teams/?page=1&page_size=100");
  });

  it("asks a manager's team report only, not their own one first", async () => {
    auth.role = "manager";
    mockedFetch.mockImplementation((path) =>
      String(path).startsWith("/v1/teams/")
        ? respond({
            count: 1,
            next: null,
            previous: null,
            results: [{ id: "t1", name: "Support", manager: { id: "u1" } }],
          })
        : respond(REPORT),
    );
    render(<ReportsPage />);
    await screen.findByRole("heading", { name: "Taux de ponctualité" });

    const reports = mockedFetch.mock.calls
      .map(([path]) => String(path))
      .filter((path) => path.startsWith("/v1/reports/global/"));
    expect(reports).toHaveLength(1);
    expect(reports[0]).toContain("target=team%3At1");
  });
  it("adds the weekly chart, the direction sections and the collaborator table", async () => {
    auth.role = "manager";
    const lucas = {
      id: "u2",
      email: "l@pb.fr",
      first_name: "Lucas",
      last_name: "Martin",
      pole: "it",
    };
    mockedFetch.mockImplementation((path) => {
      const url = String(path);
      if (url.startsWith("/v1/teams/")) {
        return respond({
          count: 1,
          next: null,
          previous: null,
          results: [{ id: "t1", name: "Support", manager: { id: "u1" } }],
        });
      }
      if (url.startsWith("/v1/reports/team/")) {
        return respond({
          team: { id: "t1", name: "Support" },
          date_from: "",
          date_to: "",
          daily_avg: 0,
          weekly_avg: 0,
          per_member: [
            {
              user: lucas,
              total_hours: 40,
              daily_avg: 0,
              weekly_avg: 0,
              late_count: 0,
              due_hours: 35,
              gap_hours: 5,
              weeks: [{ week_start: "2026-10-05", hours: 40 }],
              planned_slots: [{ weekday: 0, on_site: 2, remote: 0 }],
            },
          ],
        });
      }
      if (
        url.startsWith("/v1/contracts/") ||
        url.startsWith("/v1/absences/") ||
        url.startsWith("/v1/schedules/") ||
        url.startsWith("/v1/users/")
      ) {
        return respond({ count: 0, next: null, previous: null, results: [] });
      }
      if (url.startsWith("/v1/reports/export/")) {
        return Promise.resolve(new Response("file", { status: 200 }));
      }
      return respond(REPORT);
    });
    const createUrl = vi.fn(() => "blob:report");

    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: createUrl,
      revokeObjectURL: vi.fn(),
    });
    render(<ReportsPage />);

    expect(
      await screen.findByRole("img", {
        name: /Heures travaillées par semaine, en heures\. Sem\. 41/,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: "Taux de réalisation par direction",
      }),
    ).toBeInTheDocument();
    // No name on screen until the detail is asked for.
    expect(screen.queryByText(/Lucas Martin/)).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Afficher le détail par collaborateur",
      }),
    );
    expect(
      screen.getByRole("cell", { name: "Lucas Martin l@pb.fr" }),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Masquer le détail par collaborateur",
      }),
    );
    expect(screen.queryByText(/Lucas Martin/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Exporter en CSV/ }));
    await waitFor(() => expect(createUrl).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: /Télécharger le PDF/ }));
    await waitFor(() => expect(createUrl).toHaveBeenCalledTimes(2));
    const exportCalls = mockedFetch.mock.calls
      .map(([path]) => String(path))
      .filter((path) => path.startsWith("/v1/reports/export/"));
    expect(exportCalls).toEqual([
      expect.stringMatching(
        /^\/v1\/reports\/export\/csv\/\?.*target=team%3At1/,
      ),
      expect.stringMatching(
        /^\/v1\/reports\/export\/pdf\/\?.*target=team%3At1/,
      ),
    ]);
    expect(
      screen.queryByText("Le fichier n'a pas pu être téléchargé. Réessayez."),
    ).not.toBeInTheDocument();
    // The team filter is a list, not one button per team.
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.scrollIntoView = () => {};
    await userEvent.click(
      screen.getByRole("combobox", { name: "Filtrer par équipe" }),
    );
    await userEvent.click(
      await screen.findByRole("option", { name: "Support" }),
    );
    expect(
      screen.getByText("Support · réalisé et prévu par les contrats"),
    ).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("says when an export cannot be downloaded", async () => {
    auth.role = "manager";
    mockedFetch.mockImplementation((path) => {
      const url = String(path);
      if (url.startsWith("/v1/teams/")) {
        return respond({
          count: 1,
          next: null,
          previous: null,
          results: [{ id: "t1", name: "Support", manager: { id: "u1" } }],
        });
      }
      if (url.startsWith("/v1/reports/export/")) {
        return Promise.resolve(new Response("", { status: 500 }));
      }
      return respond(REPORT);
    });
    render(<ReportsPage />);

    fireEvent.click(
      await screen.findByRole("button", { name: /Exporter en CSV/ }),
    );

    expect(
      await screen.findByText(
        "Le fichier n'a pas pu être téléchargé. Réessayez.",
      ),
    ).toHaveAttribute("role", "alert");
  });
});
