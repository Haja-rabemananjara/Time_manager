import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render as renderDom, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Role } from "@/features/auth/jwt";
import { checkA11y } from "@/test/axe";
import {
  absence,
  ana,
  body,
  leo,
  mockedFetch,
  page,
  signIn,
  slot,
} from "@/test/fixtures/planning";

import { PlanningPage } from "./PlanningPage";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));

const anaMember = { ...ana, role: "employee", is_active: true };
const leoMember = { ...leo, role: "employee", is_active: true };

const team = {
  id: "t1",
  name: "Équipe A",
  description: "",
  manager: {
    id: "u1",
    email: "lauren@primebank.fr",
    first_name: "Lauren",
    last_name: "Mout",
    role: "manager",
    is_active: true,
  },
  member_count: 2,
  created_at: "",
};

function backend(people: unknown[] = []) {
  mockedFetch.mockImplementation(async (path: string) => {
    if (path.startsWith("/v1/schedules/")) return page([slot]);
    if (path.startsWith("/v1/leave-requests/")) return page([]);
    if (path.startsWith("/v1/absences/")) return page([absence]);
    const members = /^\/v1\/teams\/([^/]+)\/members\/$/.exec(path);
    if (members) {
      return body(
        people.map((user, index) => ({
          id: `m-${members[1]}-${index}`,
          user,
          joined_at: "2026-01-01",
          left_at: null,
        })),
      );
    }
    if (path.startsWith("/v1/teams/")) return page(people.length ? [team] : []);
    return new Response(null, { status: 404 });
  });
}

function renderPage(role: Role, id: string, people: unknown[] = []) {
  signIn(role, id);
  backend(people);
  return renderDom(
    <MemoryRouter>
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <PlanningPage />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe("PlanningPage accessibility", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    vi.setSystemTime(new Date(2026, 9, 20, 10, 0)); // Tuesday 20 October 2026
    // jsdom misses what Radix listens to.
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.scrollIntoView = () => {};
  });

  afterEach(() => {
    vi.useRealTimers();
    mockedFetch.mockReset();
    sessionStorage.clear();
  });

  it("has no axe violations (personal week, employee)", async () => {
    const { container } = renderPage("employee", "u2");
    await screen.findByText("09:00-17:00");

    expect(await checkA11y(container)).toHaveNoViolations();
  });

  it("has no axe violations (team week, manager)", async () => {
    const { container } = renderPage("manager", "u1", [anaMember, leoMember]);
    await userEvent.click(
      await screen.findByRole("link", { name: "Mon équipe" }),
    );
    await screen.findByRole("table", { name: "Planning de l'équipe" });

    expect(await checkA11y(container)).toHaveNoViolations();
  });

  it("has no axe violations (slot dialog open, manager)", async () => {
    renderPage("manager", "u1", [anaMember, leoMember]);
    await userEvent.click(
      await screen.findByRole("link", { name: "Mon équipe" }),
    );
    await screen.findByRole("table", { name: "Planning de l'équipe" });
    const [addButton] = await screen.findAllByRole("button", {
      name: /Ajouter un créneau pour/,
    });
    await userEvent.click(addButton);
    await screen.findByRole("dialog");

    expect(await checkA11y(document.body)).toHaveNoViolations();
  });
});
