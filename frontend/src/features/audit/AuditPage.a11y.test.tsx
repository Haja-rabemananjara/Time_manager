import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import { checkA11y } from "@/test/axe";

import { AuditPage } from "./AuditPage";
import type { AuditEntry, AuditPage as AuditPageData } from "./types";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

const entry = (over: Partial<AuditEntry> = {}): AuditEntry => ({
  id: "11111111-aaaa-bbbb-cccc-000000000001",
  occurred_at: "2026-10-15T22:30:00Z",
  actor: "u-admin",
  actor_name: "Lauren Ambassa",
  action: "role_changed",
  entity_type: "User",
  entity_id: "22222222-aaaa-bbbb-cccc-000000000002",
  details: { from: "employee", to: "manager" },
  ...over,
});

const page = (results: AuditEntry[]): AuditPageData => ({
  count: results.length,
  next: null,
  previous: null,
  results,
});

const marie = {
  id: "u-marie",
  email: "marie.dupont@primebank.fr",
  first_name: "Marie",
  last_name: "Dupont",
};

function serve(results: AuditEntry[]) {
  mockedFetch.mockImplementation(async (path) => {
    const [url] = path.split("?");
    if (url === "/v1/users/") return json({ results: [marie] });
    return json(page(results));
  });
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AuditPage />
    </QueryClientProvider>,
  );
}

describe("AuditPage accessibility", () => {
  beforeAll(() => {
    // cmdk scrolls the active option into view; jsdom has no layout.
    Element.prototype.scrollIntoView ??= () => {};
  });

  beforeEach(() => {
    mockedFetch.mockReset();
  });

  it("has no axe violations (table with one entry)", async () => {
    serve([entry()]);
    const { container } = renderPage();
    await screen.findByRole("table", { name: "Journal d'audit" });

    expect(await checkA11y(container)).toHaveNoViolations();
  });

  it("has no axe violations (actor picker open)", async () => {
    serve([entry()]);
    renderPage();
    await screen.findByRole("table", { name: "Journal d'audit" });
    await userEvent.click(screen.getByRole("button", { name: /^Acteur/ }));
    await screen.findByRole("listbox");

    expect(await checkA11y(document.body)).toHaveNoViolations();
  });
});
