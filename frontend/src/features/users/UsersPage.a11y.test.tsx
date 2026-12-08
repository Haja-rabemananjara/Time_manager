import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import { checkA11y } from "@/test/axe";
import userEvent from "@testing-library/user-event";

import { UsersPage } from "./UsersPage";

import type { User } from "./types";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

const marie: User = {
  id: "u1",
  email: "marie.dupont@primebank.fr",
  first_name: "Marie",
  last_name: "Dupont",
  phone: "",
  role: "employee",
  pole: "finance",
  is_active: true,
  avatar: null,
  date_joined: "2026-10-01T08:00:00Z",
};

describe("UsersPage accessibility", () => {
  beforeEach(() => {
    mockedFetch.mockReset();
    mockedFetch.mockImplementation(
      async () =>
        new Response(
          JSON.stringify({ count: 0, next: null, previous: null, results: [] }),
          { status: 200 },
        ),
    );
  });

  it("has no axe violations (empty state)", async () => {
    const { container } = render(
      <MemoryRouter>
        <UsersPage />
      </MemoryRouter>,
    );
    await screen.findByText("Aucun utilisateur pour l'instant");

    expect(await checkA11y(container)).toHaveNoViolations();
  });

  it("has no axe violations (table with one user)", async () => {
    mockedFetch.mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            count: 1,
            next: null,
            previous: null,
            results: [marie],
          }),
          { status: 200 },
        ),
    );
    const { container } = render(
      <MemoryRouter>
        <UsersPage />
      </MemoryRouter>,
    );
    await screen.findByText("Marie Dupont");

    expect(await checkA11y(container)).toHaveNoViolations();
  });

  it("has no axe violations (row actions menu open)", async () => {
    mockedFetch.mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            count: 1,
            next: null,
            previous: null,
            results: [marie],
          }),
          { status: 200 },
        ),
    );
    render(
      <MemoryRouter>
        <UsersPage />
      </MemoryRouter>,
    );
    await screen.findByText("Marie Dupont");

    await userEvent.click(
      screen.getByRole("button", { name: /Actions pour Marie Dupont/ }),
    );
    await screen.findByRole("menu");

    expect(await checkA11y(document.body)).toHaveNoViolations();
  });
});
