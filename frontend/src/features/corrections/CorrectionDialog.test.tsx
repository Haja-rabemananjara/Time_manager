import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import { checkA11y } from "@/test/axe";

import { CorrectionDialog, type CorrectedClock } from "./CorrectionDialog";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const mockedFetch = vi.mocked(apiFetch);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

// Tuesday 15 December 2026, from 08:02 to 17:00 in Paris.
const FINISHED = {
  id: "c1",
  clockIn: "2026-12-15T07:02:33.000Z",
  clockOut: "2026-12-15T16:00:12.000Z",
};
const FORGOTTEN = { ...FINISHED, clockOut: null };

function renderDialog(clock: CorrectedClock | null) {
  const onClose = vi.fn();
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <CorrectionDialog clock={clock} onClose={onClose} />
    </QueryClientProvider>,
  );
  return onClose;
}

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const send = () =>
  userEvent.click(screen.getByRole("button", { name: "Envoyer la demande" }));

const sent = () => {
  const [path, init] = mockedFetch.mock.calls[0];
  expect(path).toBe("/v1/corrections/");
  return JSON.parse(String(init?.body));
};

describe("CorrectionDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedFetch.mockImplementation(async () => json({ id: "r1" }, 201));
  });

  it("declares a forgotten departure", async () => {
    const onClose = renderDialog(FORGOTTEN);
    expect(
      screen.getByRole("dialog", { name: "Déclarer mon heure de départ" }),
    ).toHaveTextContent("mardi 15 décembre");
    expect(screen.getByLabelText("Heure d'arrivée")).toHaveValue("08:02");
    fill("Heure de départ", "17:30");
    fill("Motif", "  Oubli en partant ");
    await send();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(sent()).toEqual({
      original_clock_id: "c1",
      proposed_clock_in: FORGOTTEN.clockIn,
      proposed_clock_out: "2026-12-15T16:30:00.000Z",
      reason: "Oubli en partant",
    });
    expect(toast.success).toHaveBeenCalledWith(
      "Demande envoyée. Votre manager va la vérifier.",
    );
  });

  it("corrects a wrong arrival and keeps the departure as it was", async () => {
    const onClose = renderDialog(FINISHED);
    expect(
      screen.getByRole("dialog", { name: "Corriger mon pointage" }),
    ).toBeInTheDocument();
    fill("Heure d'arrivée", "07:30");
    fill("Motif", "Réunion en arrivant");
    await send();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(sent()).toMatchObject({
      proposed_clock_in: "2026-12-15T06:30:00.000Z",
      proposed_clock_out: FINISHED.clockOut,
    });
  });

  it("keeps the next day for the departure of a night shift", async () => {
    const onClose = renderDialog({
      id: "c2",
      clockIn: "2026-12-15T21:00:00.000Z",
      clockOut: "2026-12-16T04:00:00.000Z",
    });
    fill("Heure de départ", "06:00");
    fill("Motif", "Resté plus tard");
    await send();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(sent().proposed_clock_out).toBe("2026-12-16T05:00:00.000Z");
  });

  it("adds a day nobody clocked", async () => {
    const onClose = renderDialog(null);
    fill("Jour", "2026-12-15");
    fill("Heure d'arrivée", "09:00");
    fill("Heure de départ", "17:00");
    fill("Motif", "Oubli en télétravail");
    await send();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(sent()).toEqual({
      original_clock_id: null,
      proposed_clock_in: "2026-12-15T08:00:00.000Z",
      proposed_clock_out: "2026-12-15T16:00:00.000Z",
      reason: "Oubli en télétravail",
    });
  });

  it("asks for the day and both times", async () => {
    renderDialog(null);
    await send();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Indiquez le jour, l'heure d'arrivée et l'heure de départ.",
    );
  });

  it("refuses a departure before the arrival", async () => {
    renderDialog(FORGOTTEN);
    fill("Heure de départ", "07:30");
    await send();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Le départ doit être après l'arrivée (08:02).",
    );
    expect(mockedFetch).not.toHaveBeenCalled();
  });

  it("refuses a request that changes nothing", async () => {
    renderDialog(FINISHED);
    fill("Motif", "Rien");
    await send();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Changez l'heure d'arrivée ou l'heure de départ.",
    );
  });

  it("asks for a reason", async () => {
    renderDialog(FORGOTTEN);
    fill("Heure de départ", "17:30");
    await send();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Indiquez la raison en quelques mots.",
    );
  });

  it("shows the server's reason and stays open", async () => {
    const message = "Une demande est déjà en attente pour ce pointage.";
    mockedFetch.mockResolvedValue(json({ error: { message } }, 409));
    const onClose = renderDialog(FORGOTTEN);
    fill("Heure de départ", "17:30");
    fill("Motif", "Oubli");
    await send();
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes on cancel", async () => {
    const onClose = renderDialog(FORGOTTEN);
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("has no accessibility violations", async () => {
    renderDialog(null);
    expect(await checkA11y(document.body)).toHaveNoViolations();
  });
});
