import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import { checkA11y } from "@/test/axe";

import { PendingCorrections } from "./PendingCorrections";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const mockedFetch = vi.mocked(apiFetch);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

const REQUEST = {
  id: "r1",
  requester: {
    id: "u1",
    email: "lea@demo.test",
    first_name: "Léa",
    last_name: "Martin",
  },
  reviewer: null,
  original_clock: "c1",
  original_clock_in: "2026-12-15T07:02:00.000Z",
  original_clock_out: null,
  resulting_clock: null,
  // Tuesday 15 December 2026, 08:02 to 17:30 in Paris.
  proposed_clock_in: "2026-12-15T07:02:00.000Z",
  proposed_clock_out: "2026-12-15T16:30:00.000Z",
  reason: "Oubli en partant",
  status: "pending",
  created_at: "2026-12-16T08:00:00Z",
  decided_at: null,
  decision_comment: "",
};

/** The list answers with `requests`; a decision answers with `decision`. */
function serve(requests: object[], decision = json(REQUEST)) {
  mockedFetch.mockImplementation(async (_path, init) =>
    init?.method === "POST"
      ? decision
      : json({ next: null, results: requests }),
  );
}

function renderList() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <PendingCorrections />
    </QueryClientProvider>,
  );
}

const posts = () =>
  mockedFetch.mock.calls.filter(([, init]) => init?.method === "POST");

describe("PendingCorrections", () => {
  beforeEach(() => vi.clearAllMocks());

  it("asks for the team's pending requests", async () => {
    serve([]);
    renderList();
    expect(
      await screen.findByText("Aucun pointage à corriger."),
    ).toBeInTheDocument();
    const [path] = mockedFetch.mock.calls[0];
    expect(String(path)).toContain("scope=team");
    expect(String(path)).toContain("status=pending");
  });

  it("says when the requests cannot be loaded", async () => {
    mockedFetch.mockResolvedValue(new Response(null, { status: 500 }));
    renderList();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Les demandes n'ont pas pu être chargées.",
    );
  });

  it("shows who, which day, both times and the reason", async () => {
    serve([REQUEST]);
    const { container } = renderList();
    const item = await screen.findByRole("listitem");
    expect(item).toHaveTextContent("Léa Martin");
    expect(item).toHaveTextContent(
      "mardi 15 décembre : arrivée à 08:02, départ à 17:30",
    );
    expect(item).toHaveTextContent("Départ oublié");
    expect(item).toHaveTextContent("Enregistré : arrivée à 08:02, sans départ");
    expect(item).toHaveTextContent("« Oubli en partant »");
    expect(await checkA11y(container)).toHaveNoViolations();
  });

  it("falls back on the email without a name", async () => {
    serve([
      {
        ...REQUEST,
        requester: { ...REQUEST.requester, first_name: "", last_name: "" },
      },
    ]);
    renderList();
    expect(await screen.findByRole("listitem")).toHaveTextContent(
      "lea@demo.test",
    );
  });

  it("approves a request", async () => {
    serve([REQUEST]);
    renderList();
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Valider la correction de Léa Martin",
      }),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Correction validée pour Léa Martin.",
      ),
    );
    const [path, init] = posts()[0];
    expect(path).toBe("/v1/corrections/r1/approve/");
    expect(JSON.parse(String(init?.body))).toEqual({});
  });

  it("shows the times a correction replaces", async () => {
    serve([{ ...REQUEST, original_clock_out: "2026-12-15T16:00:00.000Z" }]);
    renderList();
    const item = await screen.findByRole("listitem");
    expect(item).toHaveTextContent("Heures à corriger");
    expect(item).toHaveTextContent(
      "Enregistré : arrivée à 08:02, départ à 17:00",
    );
  });

  it("needs the work mode of a day nobody clocked", async () => {
    serve([
      {
        ...REQUEST,
        original_clock: null,
        original_clock_in: null,
        original_clock_out: null,
      },
    ]);
    renderList();
    const item = await screen.findByRole("listitem");
    expect(item).toHaveTextContent("Pointage oublié");
    expect(item).not.toHaveTextContent("Enregistré");
    const approve = screen.getByRole("button", {
      name: "Valider la correction de Léa Martin",
    });
    await userEvent.click(approve);
    expect(toast.error).toHaveBeenCalledWith(
      "Choisissez le mode de travail de cette journée.",
    );
    expect(posts()).toHaveLength(0);

    await userEvent.click(screen.getByRole("button", { name: "Télétravail" }));
    await userEvent.click(approve);
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(JSON.parse(String(posts()[0][1]?.body))).toEqual({
      work_mode: "remote",
    });
  });

  it("tells when the approval fails", async () => {
    serve(
      [REQUEST],
      json({ error: { code: "x", message: "Demande déjà traitée." } }, 400),
    );
    renderList();
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Valider la correction de Léa Martin",
      }),
    );
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Demande déjà traitée."),
    );
  });

  it("refuses only with a reason", async () => {
    serve([REQUEST]);
    renderList();
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Refuser la correction de Léa Martin",
      }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Refuser la correction de Léa Martin ?",
    });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Refuser" }),
    );
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Expliquez en quelques mots pourquoi vous refusez.",
    );
    expect(posts()).toHaveLength(0);

    await userEvent.type(
      within(dialog).getByLabelText("Motif du refus"),
      " Vous êtes parti à 16 h ",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Refuser" }),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Correction refusée pour Léa Martin.",
      ),
    );
    const [path, init] = posts()[0];
    expect(path).toBe("/v1/corrections/r1/reject/");
    expect(JSON.parse(String(init?.body))).toEqual({
      comment: "Vous êtes parti à 16 h",
    });
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("keeps the refusal open when the server says no", async () => {
    serve(
      [REQUEST],
      json({ error: { code: "x", message: "Demande déjà traitée." } }, 400),
    );
    renderList();
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Refuser la correction de Léa Martin",
      }),
    );
    const dialog = screen.getByRole("dialog");
    await userEvent.type(
      within(dialog).getByLabelText("Motif du refus"),
      "Non",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Refuser" }),
    );
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Demande déjà traitée.",
    );
  });

  it("cancels a refusal", async () => {
    serve([REQUEST]);
    renderList();
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Refuser la correction de Léa Martin",
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(posts()).toHaveLength(0);
  });
});
