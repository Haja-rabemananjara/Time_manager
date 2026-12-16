import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import { checkA11y } from "@/test/axe";

import { DeclareDepartureDialog } from "./DeclareDepartureDialog";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const mockedFetch = vi.mocked(apiFetch);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

// Tuesday 15 December 2026, 08:02 in Paris.
const CLOCK = { id: "c1", clock_in: "2026-12-15T07:02:00.000Z" };

function renderDialog() {
  const onOpenChange = vi.fn();
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <DeclareDepartureDialog clock={CLOCK} onOpenChange={onOpenChange} />
    </QueryClientProvider>,
  );
  return onOpenChange;
}

const send = () =>
  userEvent.click(screen.getByRole("button", { name: "Envoyer la demande" }));

describe("DeclareDepartureDialog", () => {
  beforeEach(() => vi.clearAllMocks());

  it("recalls the day and the arrival", () => {
    renderDialog();
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "mardi 15 décembre, arrivée à 08:02",
    );
  });

  it("sends the departure in Paris time with the reason", async () => {
    mockedFetch.mockResolvedValue(json({ id: "r1" }, 201));
    const onOpenChange = renderDialog();
    await userEvent.type(screen.getByLabelText("Heure de départ"), "17:30");
    await userEvent.type(screen.getByLabelText("Motif"), "  Oubli en partant ");
    await send();

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    const [path, init] = mockedFetch.mock.calls[0];
    expect(path).toBe("/v1/corrections/");
    expect(JSON.parse(String(init?.body))).toEqual({
      original_clock_id: "c1",
      proposed_clock_in: "2026-12-15T07:02:00.000Z",
      proposed_clock_out: "2026-12-15T16:30:00.000Z",
      reason: "Oubli en partant",
    });
    expect(toast.success).toHaveBeenCalledWith(
      "Demande envoyée. Votre manager va la vérifier.",
    );
  });

  it("refuses a departure before the arrival", async () => {
    renderDialog();
    await userEvent.type(screen.getByLabelText("Heure de départ"), "07:30");
    await userEvent.type(screen.getByLabelText("Motif"), "Oubli");
    await send();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Le départ doit être après votre arrivée (08:02).",
    );
    expect(mockedFetch).not.toHaveBeenCalled();
  });

  it("asks for a reason", async () => {
    renderDialog();
    await userEvent.type(screen.getByLabelText("Heure de départ"), "17:30");
    await send();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Indiquez en quelques mots pourquoi le départ manque.",
    );
  });

  it("shows the server's reason and stays open", async () => {
    mockedFetch.mockResolvedValue(
      json(
        {
          error: {
            code: "correction_conflict",
            message: "Une demande est déjà en attente pour ce pointage.",
          },
        },
        409,
      ),
    );
    const onOpenChange = renderDialog();
    await userEvent.type(screen.getByLabelText("Heure de départ"), "17:30");
    await userEvent.type(screen.getByLabelText("Motif"), "Oubli");
    await send();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Une demande est déjà en attente pour ce pointage.",
    );
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("closes on cancel", async () => {
    const onOpenChange = renderDialog();
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("has no accessibility violations", async () => {
    renderDialog();
    expect(await checkA11y(document.body)).toHaveNoViolations();
  });
});
