import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { checkA11y } from "@/test/axe";
import {
  backend,
  page,
  renderPage,
  setupManagerSession,
} from "@/test/fixtures/manager";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe("ManagerPage accessibility", () => {
  setupManagerSession();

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
    backend({ teams: page([]) });
    const { container } = renderPage();
    await screen.findByText("Vous ne gérez encore aucune équipe");

    expect(await checkA11y(container)).toHaveNoViolations();
  });
});
