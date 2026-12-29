import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { vi } from "vitest";

import { AuditPage } from "@/features/audit/AuditPage";
import type {
  AuditEntry,
  AuditPage as AuditPageData,
} from "@/features/audit/types";
import { apiFetch } from "@/lib/api-client";
import { MemoryRouter } from "react-router-dom";

/** The mocked apiFetch. Each test file still declares its own vi.mock call. */
export const mockedFetch = vi.mocked(apiFetch);

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

export const entry = (over: Partial<AuditEntry> = {}): AuditEntry => ({
  id: "11111111-aaaa-bbbb-cccc-000000000001",
  // 22:30 UTC on 15 Oct is 00:30 on 16 Oct in Paris (CEST, UTC+2).
  occurred_at: "2026-10-15T22:30:00Z",
  actor: "u-admin",
  actor_name: "Lauren Ambassa",
  action: "role_changed",
  entity_type: "User",
  entity_id: "22222222-aaaa-bbbb-cccc-000000000002",
  details: { from: "employee", to: "manager" },
  names: { "22222222-aaaa-bbbb-cccc-000000000002": "Alan Turing" },
  ...over,
});

export const page = (
  results: AuditEntry[],
  over: Partial<AuditPageData> = {},
): AuditPageData => ({
  count: results.length,
  next: null,
  previous: null,
  results,
  ...over,
});

export const marie = {
  id: "u-marie",
  email: "marie.dupont@primebank.fr",
  first_name: "Marie",
  last_name: "Dupont",
};

/** Routes each request to the audit log or to the actor search. */
export function serve(audit: (query: URLSearchParams) => Response) {
  mockedFetch.mockImplementation(async (path) => {
    const [url, search = ""] = path.split("?");
    const query = new URLSearchParams(search);
    if (url === "/v1/users/") return json({ results: [marie] });
    return audit(query);
  });
}

export function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AuditPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
