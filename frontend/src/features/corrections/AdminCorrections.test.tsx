import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import { fakeToken } from "@/test/fake-token";

import { AdminCorrections } from "./AdminCorrections";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

const REQUEST = {
  id: "r1",
  requester: {
    id: "u1",
    email: "a@b.fr",
    first_name: "Léa",
    last_name: "Martin",
  },
  reviewer: null,
  original_clock: "c1",
  resulting_clock: null,
  proposed_clock_in: "2026-12-15T07:02:00.000Z",
  proposed_clock_out: "2026-12-15T16:30:00.000Z",
  reason: "Oubli",
  status: "pending",
  created_at: "2026-12-16T08:00:00Z",
  decided_at: null,
  decision_comment: "",
};

function renderAs(role: "admin" | "manager", requests: object[]) {
  sessionStorage.setItem("tm.access", fakeToken(role));
  mockedFetch.mockImplementation(
    async () =>
      new Response(JSON.stringify({ next: null, results: requests }), {
        status: 200,
      }),
  );
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <AdminCorrections />
    </QueryClientProvider>,
  );
}

describe("AdminCorrections", () => {
  afterEach(() => {
    mockedFetch.mockReset();
    sessionStorage.clear();
  });

  it("shows the waiting requests to an admin", async () => {
    renderAs("admin", [REQUEST]);
    expect(
      await screen.findByRole("region", { name: "Pointages à corriger" }),
    ).toHaveTextContent(/personnes sans manager.*Léa Martin/);
  });

  it("stays hidden while nothing waits", async () => {
    const { container } = renderAs("admin", []);
    await waitFor(() => expect(mockedFetch).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("asks nothing for another role", () => {
    const { container } = renderAs("manager", [REQUEST]);
    expect(container).toBeEmptyDOMElement();
    expect(mockedFetch).not.toHaveBeenCalled();
  });
});
