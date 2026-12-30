import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";

import { DeleteAccountSection } from "./DeleteAccountSection";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const mockedFetch = vi.mocked(apiFetch);

const email = "lauren@primebank.fr";

async function openDialog() {
  render(
    <MemoryRouter>
      <DeleteAccountSection email={email} />
    </MemoryRouter>,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Supprimer mon compte" }),
  );
  await userEvent.type(await screen.findByLabelText(email), email);
}

describe("DeleteAccountSection", () => {
  afterEach(() => vi.resetAllMocks());

  it("warns in the dialog about what is erased and what is kept", async () => {
    await openDialog();
    const note = screen.getByRole("note");
    expect(note).toHaveTextContent("Cette action est définitive");
    expect(note).toHaveTextContent("Vous ne pourrez pas annuler vous-même.");
    expect(note).toHaveTextContent(
      "Votre nom et vos heures restent 5 ans au maximum",
    );
  });

  it("explains a refused deletion and lets the user try again", async () => {
    mockedFetch.mockResolvedValue(new Response(null, { status: 500 }));
    await openDialog();
    const confirm = screen.getByRole("button", {
      name: "Supprimer définitivement",
    });
    await userEvent.click(confirm);
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "La suppression n'a pas abouti. Réessayez.",
      ),
    );
    expect(confirm).toBeEnabled();
  });

  it("shows why the last administrator cannot leave", async () => {
    const message = "C'est le dernier administrateur actif.";
    mockedFetch.mockResolvedValue(
      new Response(JSON.stringify({ error: { message } }), { status: 400 }),
    );
    await openDialog();
    await userEvent.click(
      screen.getByRole("button", { name: "Supprimer définitivement" }),
    );
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
  });
  
  it("forgets the typed e-mail on cancel", async () => {
    await openDialog();
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Supprimer mon compte" }),
    );
    expect(await screen.findByLabelText(email)).toHaveValue("");
  });
});
