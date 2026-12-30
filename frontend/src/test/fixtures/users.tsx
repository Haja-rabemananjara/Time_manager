import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";

import type { User } from "@/features/users/types";
import { UsersPage } from "@/features/users/UsersPage";
import { apiFetch } from "@/lib/api-client";
import { queryWrapper } from "@/test/query";

/** The mocked apiFetch. Each test file still declares its own vi.mock call. */
export const mockedFetch = vi.mocked(apiFetch);

export const marie: User = {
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

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

export const page = <T,>(results: T[]) => ({
  count: results.length,
  next: null,
  previous: null,
  results,
});

export function renderPage(path = "/utilisateurs") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <UsersPage />
        { wrapper: queryWrapper() },
    </MemoryRouter>,
  );
}
