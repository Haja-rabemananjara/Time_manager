import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import { checkA11y } from "@/test/axe";

import { ReportsPage } from "./ReportsPage";
import type { GlobalReport } from "./types";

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
      previous: null,
      trend: "up",
    },
    {
      key: "overtime",
      label: "Heures supplémentaires",
      value: 3,
      unit: "j",
      previous: null,
      trend: "flat",
    },
  ],
};

const respond = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

function renderPage() {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ReportsPage />
    </QueryClientProvider>,
  );
}
const lucas = {
  id: "u2",
  email: "l@pb.fr",
  first_name: "Lucas",
  last_name: "Martin",
  pole: "it",
};

function managerBackend() {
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
    return respond(REPORT);
  });
}

describe("ReportsPage accessibility", () => {
  beforeEach(() => {
    mockedFetch.mockReset();
    auth.role = "employee";
  });

  it("has no axe violations (employee, KPI cards)", async () => {
    mockedFetch.mockImplementation(() => respond(REPORT));
    const { container } = renderPage();
    await screen.findAllByRole("article");

    expect(await checkA11y(container)).toHaveNoViolations();
  });

  it("has no axe violations (empty state)", async () => {
    mockedFetch.mockImplementation(() => respond({ ...REPORT, kpis: [] }));
    const { container } = renderPage();
    await screen.findByText("Aucun indicateur disponible pour le moment.");

    expect(await checkA11y(container)).toHaveNoViolations();
  });
  it("has no axe violations (manager, charts and collaborator table)", async () => {
    auth.role = "manager";
    managerBackend();
    const { container } = renderPage();
    await screen.findByRole("img", {
      name: /Heures travaillées par semaine, en heures\. Sem\. 41/,
    });
    await screen.findByRole("heading", {
      name: "Taux de réalisation par direction",
    });
    fireEvent.click(
      screen.getByRole("button", {
        name: "Afficher le détail par collaborateur",
      }),
    );
    await screen.findByRole("cell", { name: "Lucas Martin l@pb.fr" });

    expect(await checkA11y(container)).toHaveNoViolations();
  });
});
