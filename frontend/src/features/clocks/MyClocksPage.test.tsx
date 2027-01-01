import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import { apiFetch } from "@/lib/api-client";

import { MyClocksPage } from "./MyClocksPage";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const mockedFetch = vi.mocked(apiFetch);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

const finished = {
  id: "c1",
  clock_in: "2026-11-02T09:00:00+01:00",
  clock_out: "2026-11-02T17:00:00+01:00",
  work_mode: "remote",
  status: "active",
};

let clocks: object[] = [finished];
let corrections: object[] = [];

/** Answers of the API by address; `fail` turns matching addresses into errors. */
function serve(fail?: RegExp) {
  mockedFetch.mockImplementation(async (path, init) => {
    const url = String(path);
    if (fail?.test(url)) return new Response(null, { status: 500 });
    if (init?.method === "POST")
      return json({
        id: "c1",
        clock_in: "2026-11-02T08:02:00Z",
        clock_out: null,
        work_mode: "office",
        status: "open",
      });
    if (url.includes("/clocks/me/current")) return json(null);
    if (url.includes("/clocks/me/summary")) {
      return json({
        total_hours: 8,
        days: [{ date: "2026-11-02", hours: 8 }],
      });
    }
    if (url.includes("/clocks/me")) {
      return json({ next: null, results: clocks });
    }
    if (url.includes("/corrections/")) {
      return json({ next: null, results: corrections });
    }
    if (url.includes("/reports/arrivals/")) {
      return json({ tolerance: 10, total: 0, late: 0, buckets: [] });
    }
    return json({
      target: "user:u1",
      date_from: "",
      date_to: "",
      kpis: [
        {
          key: "punctuality",
          label: "Ponctualité",
          value: 90,
          unit: "%",
          trend: "flat",
        },
      ],
    });
  });
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <TooltipProvider>
          <MyClocksPage />
        </TooltipProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const calls = (fragment: string) =>
  mockedFetch.mock.calls.filter(([path]) => String(path).includes(fragment));

describe("MyClocksPage", () => {
  beforeEach(() => vi.mocked(toast.error).mockClear());
  afterEach(() => {
    mockedFetch.mockReset();
    clocks = [finished];
    corrections = [];
  });

  it("shows the analysis of the period", async () => {
    serve();
    renderPage();
    const tiles = await screen.findByRole("region", {
      name: "Résumé de la période",
    });
    expect(within(tiles).getByText("1 jour pointé")).toBeInTheDocument();
    expect(within(tiles).getByText("1 j")).toBeInTheDocument();
    expect(await screen.findByText("Ponctualité")).toBeInTheDocument();
    expect(await screen.findByText("Terminé")).toBeInTheDocument();
    expect(
      await screen.findByText("Aucun jour planifié et pointé sur la période."),
    ).toBeInTheDocument();
  });

  it("reloads the period after clocking in", async () => {
    serve();
    renderPage();
    await screen.findByRole("region", { name: "Résumé de la période" });
    const before = calls("/clocks/me/summary").length;
    await userEvent.click(
      await screen.findByRole("button", { name: "Pointer mon arrivée" }),
    );
    await waitFor(() =>
      expect(calls("/clocks/me/summary").length).toBeGreaterThan(before),
    );
    expect(calls("/clocks/in")).toHaveLength(1);
    expect(toast.success).toHaveBeenCalledWith("Arrivée enregistrée à 09:02.");
  });

  it("tells when clocking in fails", async () => {
    serve(/clocks\/in/);
    renderPage();
    await screen.findByRole("region", { name: "Résumé de la période" });
    await userEvent.click(
      await screen.findByRole("button", { name: "Pointer mon arrivée" }),
    );
    await waitFor(() => expect(toast.error).toHaveBeenCalledOnce());
  });

  it("offers to retry when the clocks cannot be loaded", async () => {
    serve(/clocks\/me\/summary/);
    renderPage();
    expect(
      await screen.findByText("Vos pointages n'ont pas pu être chargés."),
    ).toBeInTheDocument();
    serve();
    await userEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(
      await screen.findByRole("region", { name: "Résumé de la période" }),
    ).toBeInTheDocument();
  });

  it("tells when the arrivals cannot be loaded", async () => {
    serve(/reports\/arrivals/);
    renderPage();
    expect(
      await screen.findByText("Ces données n'ont pas pu être chargées."),
    ).toBeInTheDocument();
  });
});

describe("MyClocksPage, a forgotten departure", () => {
  const forgotten = {
    ...finished,
    id: "c9",
    clock_out: null,
    status: "incomplete",
  };
  afterEach(() => {
    mockedFetch.mockReset();
    clocks = [finished];
    corrections = [];
  });

  it("opens the form to declare the departure", async () => {
    clocks = [forgotten];
    serve();
    renderPage();
    await userEvent.click(
      await screen.findByRole("button", { name: /Déclarer mon départ du/ }),
    );
    expect(
      await screen.findByRole("dialog", {
        name: "Déclarer mon heure de départ",
      }),
    ).toBeInTheDocument();
  });

  it("says when a request is already waiting", async () => {
    clocks = [forgotten];
    corrections = [{ id: "r1", original_clock: "c9", status: "pending" }];
    serve();
    renderPage();
    expect(await screen.findByText("Demande envoyée")).toBeInTheDocument();
  });

  it("opens the form to add a day nobody clocked, and closes it", async () => {
    serve();
    renderPage();
    await userEvent.click(
      await screen.findByRole("button", { name: "Ajouter un pointage oublié" }),
    );
    expect(await screen.findByLabelText("Jour")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("lists the added days still waiting", async () => {
    corrections = [
      {
        id: "r2",
        original_clock: null,
        proposed_clock_in: "2026-12-15T08:00:00Z",
        proposed_clock_out: "2026-12-15T16:00:00Z",
      },
    ];
    serve();
    renderPage();
    expect(
      await screen.findByText(/Ajout en attente de validation/),
    ).toHaveTextContent("mardi 15 décembre, 09:00 – 17:00");
  });
});
