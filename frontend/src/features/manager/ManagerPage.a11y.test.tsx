import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import { checkA11y } from "@/test/axe";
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

const alertOf = (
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

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

function backend(
  teams: unknown = page([
    { id: "t1", name: "Support", manager: { id: "u1" }, member_count: 2 },
  ]),
) {
  mockedFetch.mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/members/")) return json([]);
    if (url.startsWith("/v1/teams/")) return json(teams);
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
          alertOf(ines, "no_clock", "danger", "Aucun pointage"),
          alertOf(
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

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/manager"]}>
        <ManagerPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ManagerPage accessibility", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 22, 13, 10)); // Thursday 22 October 2026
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

  it("has no axe violations (dashboard with alerts and requests)", async () => {
    backend();
    const { container } = renderPage();
    await screen.findByRole("heading", { level: 1, name: "Mon équipe" });
    await screen.findByText("Sur site · 09:00 - 17:00");
    await screen.findByText("Aucun pointage");
    await screen.findByRole("heading", { name: "Taux de ponctualité" });

    expect(await checkA11y(container)).toHaveNoViolations();
  });

  it("has no axe violations (period popover open)", async () => {
    backend();
    renderPage();
    await screen.findByText("Aucun pointage");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /^Période/ }));
    await screen.findByRole("button", { name: "Ce mois" });

    expect(await checkA11y(document.body)).toHaveNoViolations();
  });

  it("has no axe violations (no team yet)", async () => {
    backend(page([]));
    const { container } = renderPage();
    await screen.findByText("Vous ne gérez encore aucune équipe");

    expect(await checkA11y(container)).toHaveNoViolations();
  });
});
