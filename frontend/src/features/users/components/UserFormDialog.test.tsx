import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { ApiError } from "../hooks/use-user-actions";
import { UserFormDialog } from "./UserFormDialog";

async function fillForm(onSubmit: () => Promise<unknown>) {
  const onOpenChange = vi.fn();
  render(
    <UserFormDialog
      open
      onOpenChange={onOpenChange}
      actorRole="admin"
      onSubmit={onSubmit}
      isPending={false}
    />,
  );
  await userEvent.type(screen.getByLabelText("Prénom"), "Marie");
  await userEvent.type(screen.getByLabelText("Nom"), "Dupont");
  await userEvent.type(
    screen.getByLabelText("Adresse e-mail"),
    "marie@primebank.fr",
  );
  return onOpenChange;
}

const submit = () =>
  userEvent.click(
    screen.getByRole("button", { name: "Ajouter l'utilisateur" }),
  );

describe("UserFormDialog", () => {
  beforeAll(() => {
    // jsdom lacks these browser APIs; the Radix select needs them.
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.scrollIntoView = () => {};
  });

  it("shows the errors of the API next to the fields", async () => {
    const onOpenChange = await fillForm(() =>
      Promise.reject(
        new ApiError("Vérifiez le formulaire.", {
          email: "Un compte existe déjà avec cet email.",
        }),
      ),
    );
    await submit();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(
      screen.getByText("Un compte existe déjà avec cet email."),
    ).toBeInTheDocument();
    expect(screen.getByText("Vérifiez le formulaire.")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("explains any other failure", async () => {
    await fillForm(() => Promise.reject(new Error("network")));
    await submit();
    expect(
      await screen.findByText("Le serveur n'a pas pu enregistrer. Réessayez."),
    ).toBeInTheDocument();
  });

  it("sends the chosen department, then back to none", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await fillForm(onSubmit);
    const pole = screen.getByLabelText("Département");

    await userEvent.click(pole);
    await userEvent.click(await screen.findByRole("option", { name: "IT" }));
    await userEvent.click(pole);
    await userEvent.click(await screen.findByRole("option", { name: "Aucun" }));
    await submit();

    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ pole: "" });
  });

  it("closes on cancel", async () => {
    const onOpenChange = await fillForm(vi.fn());
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
