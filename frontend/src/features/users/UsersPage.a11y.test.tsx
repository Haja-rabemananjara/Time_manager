import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { checkA11y } from "@/test/axe";
import {
  json,
  marie,
  mockedFetch,
  page,
  renderPage,
} from "@/test/fixtures/users";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));

describe("UsersPage accessibility", () => {
  beforeEach(() => {
    mockedFetch.mockReset();
    mockedFetch.mockImplementation(async () => json(page([])));
  });

  it("has no axe violations (empty state)", async () => {
    const { container } = renderPage();
    await screen.findByText("Aucun utilisateur pour l'instant");

    expect(await checkA11y(container)).toHaveNoViolations();
  });

  it("has no axe violations (table with one user)", async () => {
    mockedFetch.mockImplementation(async () => json(page([marie])));
    const { container } = renderPage();
    await screen.findByText("Marie Dupont");

    expect(await checkA11y(container)).toHaveNoViolations();
  });

  it("has no axe violations (row actions menu open)", async () => {
    mockedFetch.mockImplementation(async () => json(page([marie])));
    renderPage();
    await screen.findByText("Marie Dupont");

    await userEvent.click(
      screen.getByRole("button", { name: /Actions pour Marie Dupont/ }),
    );
    await screen.findByRole("menu");

    expect(await checkA11y(document.body)).toHaveNoViolations();
  });
});
