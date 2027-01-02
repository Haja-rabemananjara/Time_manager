import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import { apiFetch } from "@/lib/api-client";
import { checkA11y } from "@/test/axe";
import { fakeToken } from "@/test/fake-token";

import { HomePage } from "./HomePage";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const mockedFetch = vi.mocked(apiFetch);

const json = (body: unknown) => new Response(JSON.stringify(body));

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
        total_hours: 11.5,
        days: [
          { date: "2026-10-19", hours: 7.5 },
          { date: "2026-10-20", hours: 4 },
        ],
      });
    }
    if (url.includes("/clocks/me")) {
      return json({
        next: null,
        results: [
          {
            id: "c1",
            clock_in: "2026-10-20T06:32:00Z",
            clock_out: "2026-10-20T10:32:00Z",
            work_mode: "office",
            status: "active",
          },
        ],
      });
    }
    if (url.includes("/reports/arrivals/")) {
      return json({ tolerance: 10, total: 12, late: 3, buckets: [] });
    }
    if (url.includes("/reports/global/")) {
      return json({
        kpis: [
          { key: "punctuality", value: 91.7 },
          { key: "hours_balance", value: 1.5 },
        ],
      });
    }
    return json({ first_name: "Lauren" });
  });
}

const renderPage = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter>
        <TooltipProvider>
          <HomePage />
        </TooltipProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );

const calls = (part: string) =>
  mockedFetch.mock.calls.filter(([path]) => String(path).includes(part));

describe("HomePage", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-10-20T12:00:00Z")); // Tuesday, 14:00 in Paris
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
    mockedFetch.mockReset();
    sessionStorage.clear();
  });

  it("draws the day as the course of the sun, with the time clocked in", async () => {
    serve();
    renderPage();
    expect(
      await screen.findByRole("figure", {
        name: "Ma journée, de 8 h à 18 h (horaires habituels). Arrivée à 8 h 32 · Fin prévue à 18 h · 4 h pointées.",
      }),
    ).toBeInTheDocument();
  });

  it("follows today's slot, and shows no course on a day off", async () => {
    sessionStorage.setItem(
      "tm.access",
      fakeToken("employee", "lauren@primebank.fr", { user_id: "u1" }),
    );
    const slot = {
      id: "s1",
      date: "2026-10-20",
      planned_start: "09:30:00",
      planned_end: "17:30:00",
      type: "work",
    };
    serve();
    const answer = mockedFetch.getMockImplementation()!;
    let type = "work";
    mockedFetch.mockImplementation(async (path, init) =>
      String(path).includes("/schedules/")
        ? json({ next: null, results: [{ ...slot, type }] })
        : String(path).includes("/absences/")
          ? json({ next: null, results: [] })
          : answer(path, init),
    );
    const { unmount } = renderPage();
    expect(
      await screen.findByRole("figure", {
        name: /^Ma journée, de 9 h 30 à 17 h 30\./,
      }),
    ).toBeInTheDocument();
    unmount();

    type = "leave";
    renderPage();
    expect(await screen.findByText(/, Lauren$/)).toBeInTheDocument();
    await waitFor(() => expect(calls("/absences/").length).toBeGreaterThan(1));
    expect(screen.queryByRole("figure", { name: /^Ma journée/ })).toBeNull();
  });

  it("says above the clock that a departure is missing", async () => {
    serve();
    const answer = mockedFetch.getMockImplementation()!;
    mockedFetch.mockImplementation(async (path, init) => {
      const url = String(path);
      if (url.includes("/corrections/"))
        return json({ next: null, results: [] });
      if (!url.includes("/clocks/me/review")) return answer(path, init);
      return json({
        next: null,
        results: [
          {
            id: "c9",
            clock_in: "2026-10-19T06:00:00Z",
            clock_out: null,
            work_mode: "office",
            status: "incomplete",
          },
        ],
      });
    });
    renderPage();
    expect(
      await screen.findByText(/pointage du lundi 19 octobre/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Déclarer mon départ" }),
    ).toBeEnabled();
  });

  it("greets the user by first name", async () => {
    serve();
    renderPage();
    expect(await screen.findByText(/, Lauren$/)).toBeInTheDocument();
  });

  it("greets without a name when the profile cannot be loaded", async () => {
    serve(/users\/me/);
    renderPage();
    expect(
      await screen.findByRole("heading", { level: 1, name: "Bonjour" }),
    ).toHaveAttribute("aria-busy", "false");
    expect(await screen.findByText("91,7 %")).toBeInTheDocument();
  });

  it("shows the figures of the API", async () => {
    serve();
    const { container } = renderPage();

    expect(await screen.findByText("11 h 30")).toBeInTheDocument();
    expect(await screen.findByText("91,7 %")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("1 h 30")).toBeInTheDocument();
    expect(screen.getByText("7 h 30")).toBeInTheDocument();
    expect(await screen.findByText("Départ")).toBeInTheDocument();
    expect(screen.getByText("08:32")).toBeInTheDocument();

    // The month so far, for the signed-in person.
    expect(calls("/reports/global/")[0][0]).toBe(
      "/v1/reports/global/?from=2026-10-01&to=2026-10-20",
    );
    expect(await checkA11y(container)).toHaveNoViolations();
  });

  it("refreshes the figures after a clock in", async () => {
    serve();
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("91,7 %");

    await user.click(
      screen.getByRole("button", { name: "Pointer mon arrivée" }),
    );
    await waitFor(() => expect(calls("/reports/global/")).toHaveLength(2));
    expect(calls("/clocks/me/summary")).toHaveLength(2);
    expect(toast.success).toHaveBeenCalledWith("Arrivée enregistrée à 09:02.");
  });

  it("says when the clock in failed", async () => {
    serve(/clocks\/in/);
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("91,7 %");

    await user.click(
      screen.getByRole("button", { name: "Pointer mon arrivée" }),
    );
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
  });

  it("offers to retry rather than showing zeros", async () => {
    serve(/reports\/global/);
    const user = userEvent.setup();
    renderPage();

    const retry = await screen.findByRole("button", { name: "Réessayer" });
    expect(screen.queryByText("Retards")).not.toBeInTheDocument();
    serve();
    await user.click(retry);
    expect(await screen.findByText("91,7 %")).toBeInTheDocument();
  });

  it("blocks the button while clocking is not available", async () => {
    serve(/clocks\/me\/current/);
    renderPage();
    expect(
      await screen.findByText("Aucun pointage en cours"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Pointer mon arrivée" }),
    ).toHaveAttribute("aria-disabled", "true");
  });
});
