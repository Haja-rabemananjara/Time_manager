import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { checkA11y } from "@/test/axe";
import { ines, lucas, mockedFetch } from "@/test/fixtures/manager";

import { UndeclaredDepartures } from "./UndeclaredDepartures";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));

const answer = (undeclared: unknown[], status = 200) =>
  mockedFetch.mockResolvedValue(
    new Response(
      JSON.stringify({ date: "2026-10-21", anomalies: [], undeclared }),
      { status },
    ),
  );

function renderList() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <UndeclaredDepartures teamId="t1" />
    </QueryClientProvider>,
  );
}

describe("UndeclaredDepartures", () => {
  afterEach(() => {
    mockedFetch.mockReset();
  });

  it("says who still has to declare a departure, and for which day", async () => {
    answer([
      { id: "c1", user: lucas, clock_in: "2026-10-12T06:30:00Z" },
      {
        id: "c2",
        user: { ...ines, first_name: "" },
        clock_in: "2026-10-20T07:00:00Z",
      },
    ]);
    const { container } = renderList();

    expect(await screen.findByText("Lucas Martin")).toBeInTheDocument();
    expect(
      screen.getByText("lundi 12 octobre, arrivée à 08:30"),
    ).toBeInTheDocument();
    expect(screen.getByText("En attente de Lucas")).toBeInTheDocument();
    expect(screen.getByText("En attente de la personne")).toBeInTheDocument();
    await checkA11y(container);
  });

  it("says when nothing is left to declare", async () => {
    answer([]);
    renderList();
    expect(
      await screen.findByText("Aucun départ à déclarer."),
    ).toBeInTheDocument();
  });

  it("says when the list cannot be loaded", async () => {
    answer([], 500);
    renderList();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});
