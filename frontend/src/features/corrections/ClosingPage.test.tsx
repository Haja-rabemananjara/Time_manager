import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import { addDays, addMonths, endOfMonth, today } from "@/lib/day";
import { checkA11y } from "@/test/axe";

import { ClosingPage } from "./ClosingPage";
import type { ClosingGroup } from "./types";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() },
}));
const mockedFetch = vi.mocked(apiFetch);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

const person = (id: string, first_name: string) => ({
  id,
  email: `${id}@b.fr`,
  first_name,
  last_name: "Martin",
});

const request = (id: string, daysAgo: number) => ({
  id,
  requester: person("u1", "Léa"),
  proposed_clock_in: "2026-12-15T07:02:00Z",
  proposed_clock_out: "2026-12-15T16:30:00Z",
  created_at: `${addDays(today(), -daysAgo)}T12:00:00Z`,
});

const PAUL: ClosingGroup = {
  manager: person("m1", "Paul"),
  corrections: [request("r1", 3), request("r2", 0)],
  undeclared: 1,
  reminded_today: false,
};
const NOBODY: ClosingGroup = {
  manager: null,
  corrections: [request("r3", 1)],
  undeclared: 0,
  reminded_today: false,
};

function backend(
  groups: ClosingGroup[],
  answer = json({ sent: true }),
  total_expired = 0,
) {
  mockedFetch.mockImplementation(async (path) =>
    String(path).includes("/remind/")
      ? answer
      : json({
          until: "2026-12-31",
          total_corrections: 3,
          total_undeclared: 1,
          total_expired,
          groups,
        }),
  );
}

const show = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ClosingPage />
    </QueryClientProvider>,
  );

const remindPaul = async () =>
  fireEvent.click(
    await screen.findByRole("button", { name: "Relancer Paul Martin" }),
  );

describe("ClosingPage", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lists the waiting corrections under each manager", async () => {
    backend([PAUL, NOBODY]);
    const { container } = show();

    const paul = await screen.findByRole("region", { name: "Paul Martin" });
    expect(paul).toHaveTextContent(
      "2 corrections à valider · 1 départ oublié non déclaré",
    );
    expect(paul).toHaveTextContent("15 décembre, 08:02 – 17:30");
    expect(paul).toHaveTextContent("en attente depuis 3 jours");
    expect(paul).toHaveTextContent("demandée aujourd'hui");
    expect(screen.getByRole("status")).toHaveTextContent(
      "3 corrections à valider",
    );
    // Nobody to remind: the admins decide.
    expect(
      screen.getByRole("region", { name: "Sans manager" }),
    ).toHaveTextContent("À décider par un administrateur");
    expect(screen.getAllByRole("button", { name: /Relancer/ })).toHaveLength(1);
    expect(await checkA11y(container)).toHaveNoViolations();
  });

  it("reminds a manager for the month shown", async () => {
    backend([PAUL]);
    show();
    await remindPaul();

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Relance envoyée à Paul Martin.",
      ),
    );
    expect(mockedFetch).toHaveBeenCalledWith(
      "/v1/corrections/closing/remind/",
      {
        method: "POST",
        body: JSON.stringify({ manager: "m1", until: endOfMonth(today()) }),
      },
    );
  });

  it("says when the manager was already reminded", async () => {
    backend([PAUL], json({ sent: false }));
    show();
    await remindPaul();
    await waitFor(() => expect(toast.info).toHaveBeenCalled());
  });

  it("gives the reason when the reminder is refused", async () => {
    backend([PAUL], json({ error: { message: "Rien en attente." } }, 400));
    show();
    await remindPaul();
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Rien en attente."),
    );
  });

  it("does not offer a second reminder the same day", async () => {
    backend([{ ...PAUL, reminded_today: true }]);
    show();
    expect(
      await screen.findByRole("button", {
        name: "Paul Martin : relance envoyée aujourd'hui",
      }),
    ).toBeDisabled();
  });

  it("changes the month and says when everything is settled", async () => {
    backend([]);
    show();
    expect(
      await screen.findByText(/la période peut être clôturée/),
    ).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button")[0]);

    const previous = endOfMonth(addMonths(today(), -1));
    await waitFor(() =>
      expect(mockedFetch).toHaveBeenLastCalledWith(
        `/v1/corrections/closing/?until=${previous}`,
      ),
    );
  });

  it("says there is nothing to do for a manager with no correction", async () => {
    backend([{ ...PAUL, corrections: [], undeclared: 6 }]);
    const { container } = show();
    const paul = await screen.findByRole("region", { name: "Paul Martin" });
    expect(paul).toHaveTextContent(/^Paul Martin0 correction à faire$/);
    expect(screen.getByText(/compte 0 h/)).toBeInTheDocument();
    expect(await checkA11y(container)).toHaveNoViolations();
  });

  it("does not let departures too old to be fixed keep the month open", async () => {
    backend([], undefined, 378);
    show();
    expect(
      await screen.findByText(/la période peut être clôturée/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/378 départs oubliés sont trop anciens/),
    ).toHaveTextContent("ne bloquent pas la clôture");
  });

  it("offers to retry after a failure", async () => {
    mockedFetch.mockResolvedValueOnce(json({}, 500));
    show();
    const retry = await screen.findByRole("button", { name: "Réessayer" });
    backend([PAUL]);
    fireEvent.click(retry);
    expect(
      await screen.findByRole("region", { name: "Paul Martin" }),
    ).toBeInTheDocument();
  });
});
