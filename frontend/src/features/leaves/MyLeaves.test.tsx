import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { checkA11y } from "@/test/axe";
import {
  json,
  LEAVE,
  mockedFetch,
  refused,
  serve,
  writes,
} from "@/test/fixtures/leaves";

import { MyLeaves } from "./MyLeaves";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function show() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MyLeaves />
    </QueryClientProvider>,
  );
}

const click = async (name: string) =>
  userEvent.click(await screen.findByRole("button", { name }));

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const send = () => click("Envoyer la demande");

beforeEach(() => {
  vi.clearAllMocks();
  // jsdom misses what the Radix select listens to.
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.scrollIntoView = () => {};
});

describe("MyLeaves", () => {
  it("lists the requests with their answer, without those already over", async () => {
    serve([
      LEAVE,
      { ...LEAVE, id: "l2", type: "rtt", status: "approved" },
      {
        ...LEAVE,
        id: "l3",
        status: "rejected",
        decision_comment: "Trop d'absents",
      },
      { ...LEAVE, id: "l4", start_date: "2020-01-07", end_date: "2020-01-09" },
    ]);
    const { container } = show();
    const items = await screen.findAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent("Congés payésEn attente");
    expect(items[1]).toHaveTextContent("RTTAcceptée");
    expect(items[2]).toHaveTextContent("Refusée");
    expect(items[2]).toHaveTextContent("« Trop d'absents »");
    // Only a pending request can be withdrawn.
    expect(screen.getAllByRole("button", { name: /^Retirer/ })).toHaveLength(1);
    expect(await checkA11y(container)).toHaveNoViolations();
  });

  it("says when there is nothing, and when the list cannot be loaded", async () => {
    serve([]);
    const { unmount } = show();
    expect(
      await screen.findByText("Aucune demande en cours."),
    ).toBeInTheDocument();
    unmount();

    mockedFetch.mockResolvedValue(json({}, 500));
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Vos demandes n'ont pas pu être chargées.",
    );
  });

  it("sends a request with the chosen type and days", async () => {
    serve([]);
    show();
    await click("Demander un congé");
    const dialog = screen.getByRole("dialog", { name: "Demander un congé" });
    expect(await checkA11y(dialog)).toHaveNoViolations();
    await userEvent.click(screen.getByLabelText("Type de congé"));
    expect(
      screen.queryByRole("option", { name: "Arrêt maladie" }),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("option", { name: "RTT" }));
    fill("Premier jour", "2099-01-07");
    fill("Dernier jour (inclus)", "2099-01-09");
    await send();
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Votre demande de congé a été envoyée.",
      ),
    );
    expect(writes()).toEqual([
      [
        "POST",
        "/v1/leave-requests/",
        { type: "rtt", start_date: "2099-01-07", end_date: "2099-01-09" },
      ],
    ]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("checks the days before sending", async () => {
    serve([]);
    show();
    await click("Demander un congé");
    await send();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Indiquez le premier et le dernier jour.",
    );
    fill("Premier jour", "2099-01-09");
    fill("Dernier jour (inclus)", "2099-01-07");
    await send();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Le dernier jour doit être le même jour ou après le premier.",
    );
    expect(writes()).toEqual([]);
  });

  it("gives the server's reason and keeps the form open", async () => {
    serve([], refused("Une demande est déjà en attente sur ces dates."));
    show();
    await click("Demander un congé");
    fill("Premier jour", "2099-01-07");
    fill("Dernier jour (inclus)", "2099-01-07");
    await send();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Une demande est déjà en attente sur ces dates.",
    );
    await click("Annuler");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  const withdraw = async () => {
    await click("Retirer la demande du 7 janvier 2099 au 9 janvier 2099");
    const dialog = screen.getByRole("dialog", {
      name: "Retirer cette demande ?",
    });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Retirer la demande" }),
    );
  };

  it("withdraws a pending request after a confirmation", async () => {
    serve([LEAVE], json(null, 204));
    show();
    await withdraw();
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Votre demande de congé a été retirée.",
      ),
    );
    expect(writes()).toEqual([
      ["DELETE", "/v1/leave-requests/l1/", undefined],
    ]);
  });

  it("says when the manager has just decided", async () => {
    serve([LEAVE], refused("Cette demande a déjà été traitée."));
    show();
    await withdraw();
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Cette demande a déjà été traitée.",
      ),
    );
  });
});