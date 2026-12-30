import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { checkA11y } from "@/test/axe";
import {
  REPORT,
  managerBackend,
  mockedFetch,
  renderWithQuery,
  respond,
} from "@/test/fixtures/reports";

import { ReportsPage } from "./ReportsPage";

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

const renderPage = () => renderWithQuery(<ReportsPage />);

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
