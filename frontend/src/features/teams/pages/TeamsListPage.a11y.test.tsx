import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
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
import { checkA11y } from "@/test/axe";
import { fakeToken } from "@/test/fake-token";
import userEvent from "@testing-library/user-event";

import TeamsListPage from "./TeamsListPage";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

const amina = {
  id: "u1",
  email: "amina.diallo@pb.fr",
  first_name: "Amina",
  last_name: "Diallo",
};
const fatou = {
  id: "u2",
  email: "fatou.simon@pb.fr",
  first_name: "Fatou",
  last_name: "Simon",
};

const account = (person: typeof amina, role: Role) => ({
  ...person,
  phone: "",
  role,
  pole: "",
  is_active: true,
  avatar: null,
  date_joined: "",
});

const membership = (person: typeof amina) => ({
  id: `m-${person.id}`,
  user: person,
  joined_at: "2026-10-01",
  left_at: null,
});

const team = (id: string, name: string, member_count: number) => ({
  id,
  name,
  description: "",
  manager: amina,
  member_count,
  created_at: "2026-10-01T09:00:00Z",
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

const page = <T,>(results: T[]) => ({
  count: results.length,
  next: null,
  previous: null,
  results,
});

function renderPage(role: Role) {
  sessionStorage.setItem("tm.access", fakeToken(role));
  mockedFetch.mockImplementation(async (input) => {
    const path = String(input);
    if (path.startsWith("/v1/teams/?")) {
      return json(
        page([team("t1", "Agence Opéra", 2), team("t2", "Support", 0)]),
      );
    }
    if (path === "/v1/teams/t1/members/") {
      return json([membership(amina), membership(fatou)]);
    }
    if (path === "/v1/teams/t2/members/") return json([]);
    if (path.startsWith("/v1/contracts/?")) return json(page([]));
    if (path.startsWith("/v1/users/?")) {
      return json(
        page([account(amina, "manager"), account(fatou, "employee")]),
      );
    }
    return json({}, 404);
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <TeamsListPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("TeamsListPage accessibility", () => {
  beforeAll(() => {
    // cmdk scrolls the active option into view; jsdom has no layout.
    Element.prototype.scrollIntoView ??= () => {};
  });

  beforeEach(() => mockedFetch.mockReset());
  afterEach(() => sessionStorage.clear());

  it("has no axe violations (manager, list of teams)", async () => {
    const { container } = renderPage("manager");
    await screen.findAllByText("Agence Opéra");

    expect(await checkA11y(container)).toHaveNoViolations();
  });

  it("has no axe violations (team panel with members)", async () => {
    const { container } = renderPage("manager");
    await screen.findByLabelText("Équipe Agence Opéra");
    await screen.findAllByLabelText(/Retirer .* de l'équipe/);

    expect(await checkA11y(container)).toHaveNoViolations();
  });

  it("has no axe violations (delete confirmation open, admin)", async () => {
    renderPage("admin");
    await userEvent.click(
      await screen.findByRole("button", { name: /Supprimer l'équipe/ }),
    );
    await screen.findByRole("alertdialog");

    expect(await checkA11y(document.body)).toHaveNoViolations();
  });

  it("has no axe violations (team panel, admin)", async () => {
    const { container } = renderPage("admin");
    await screen.findByRole("button", { name: /Supprimer l'équipe/ });

    expect(await checkA11y(container)).toHaveNoViolations();
  });
});
