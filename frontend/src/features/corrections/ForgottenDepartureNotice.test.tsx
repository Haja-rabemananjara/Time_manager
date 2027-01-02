import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import { checkA11y } from "@/test/axe";

import { ForgottenDepartureNotice } from "./ForgottenDepartureNotice";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const mockedFetch = vi.mocked(apiFetch);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

const NOW = new Date("2026-12-16T08:00:00Z");

const forgotten = (id: string, clock_in: string) => ({
  id,
  clock_in,
  clock_out: null,
  work_mode: "office",
  status: "incomplete",
});

// Tuesday 15 December 2026, 08:02 in Paris.
const TUESDAY = forgotten("c1", "2026-12-15T07:02:00Z");
const MONDAY = forgotten("c2", "2026-12-14T07:30:00Z");
const TOO_OLD = forgotten("c3", "2026-11-01T07:30:00Z");

/** The clocks to fix; a request sent during the test joins the waiting ones. */
function serve(clocks: unknown[], waiting: string[] = []) {
  const requests = [...waiting];
  mockedFetch.mockImplementation(async (path, init) => {
    if (init?.method === "POST") {
      requests.push(JSON.parse(String(init.body)).original_clock_id);
      return json({ id: "r1" }, 201);
    }
    return String(path).includes("/clocks/me/review")
      ? json({ next: null, results: clocks })
      : json({
          next: null,
          results: requests.map((id) => ({
            id: `r-${id}`,
            original_clock: id,
          })),
        });
  });
}

function renderNotice() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <ForgottenDepartureNotice now={NOW} />
    </QueryClientProvider>,
  );
  return client;
}

/** Nothing on screen once both lists are read. */
async function expectNothing(client: QueryClient) {
  await waitFor(() => expect(mockedFetch).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(client.isFetching()).toBe(0));
  expect(screen.queryByText("Départ non pointé")).not.toBeInTheDocument();
}

describe("ForgottenDepartureNotice", () => {
  beforeEach(() => vi.clearAllMocks());

  it("names the day and passes axe", async () => {
    serve([TUESDAY]);
    renderNotice();
    const notice = await screen.findByRole("note");
    expect(notice).toHaveTextContent(
      "Votre pointage du mardi 15 décembre, commencé à 08:02, est resté ouvert.",
    );
    expect(notice).not.toHaveTextContent("ensuite");
    await checkA11y(notice);
  });

  it("declares the departure, then shows the next one", async () => {
    serve([TUESDAY, MONDAY]);
    renderNotice();
    expect(
      await screen.findByText(/Un autre départ est à déclarer ensuite/),
    ).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "Déclarer mon départ" }),
    );
    fireEvent.change(screen.getByLabelText("Heure de départ"), {
      target: { value: "17:30" },
    });
    fireEvent.change(screen.getByLabelText("Motif"), {
      target: { value: "Oubli en partant" },
    });
    await userEvent.click(
      screen.getByRole("button", { name: "Envoyer la demande" }),
    );

    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent("lundi 14 décembre");
  });

  it("counts the other departures", async () => {
    serve([TUESDAY, MONDAY, { ...MONDAY, id: "c4" }]);
    renderNotice();
    expect(
      await screen.findByText(/2 autres départs sont à déclarer ensuite/),
    ).toBeInTheDocument();
  });

  it("stays quiet when the departure is already declared", async () => {
    serve([TUESDAY], ["c1"]);
    await expectNothing(renderNotice());
  });

  it("leaves out a departure too old to be declared", async () => {
    serve([TOO_OLD]);
    await expectNothing(renderNotice());
  });
});
