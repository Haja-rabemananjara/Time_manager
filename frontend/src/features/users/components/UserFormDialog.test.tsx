import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { ApiError } from "../hooks/use-user-actions";
import type { User } from "../types";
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

  describe("when an account is edited", () => {
    const marie: User = {
      id: "u1",
      email: "marie@primebank.fr",
      first_name: "Marie",
      last_name: "Dupont",
      phone: "",
      role: "employee",
      pole: "",
      is_active: true,
      avatar: null,
      date_joined: "2026-01-05",
    };

    function edit(user: User, actorRole: "admin" | "manager" = "admin") {
      render(
        <UserFormDialog
          open
          onOpenChange={vi.fn()}
          user={user}
          actorRole={actorRole}
          onSubmit={vi.fn()}
          isPending={false}
        />,
      );
    }

    async function pick(label: string) {
      await userEvent.click(screen.getByLabelText("Rôle"));
      await userEvent.click(await screen.findByRole("option", { name: label }));
    }

    it("lets only an admin change the e-mail", () => {
      edit(marie, "manager");
      expect(screen.getByLabelText("Adresse e-mail")).toBeDisabled();
    });

    it("warns that the new e-mail opens the account", async () => {
      edit(marie);
      const email = screen.getByLabelText("Adresse e-mail");
      await userEvent.type(email, "x");
      expect(screen.getByRole("note")).toHaveTextContent(
        "Marie se connectera avec cette adresse",
      );
      await userEvent.type(email, "{Backspace}");
      expect(screen.queryByRole("note")).not.toBeInTheDocument();
    });


    it("says nothing while the role stays the same", () => {
      edit(marie);
      expect(screen.queryByRole("note")).not.toBeInTheDocument();
    });

    it.each([
      ["employee", "Administrateur", "Un administrateur gère tous les comptes"],
      ["employee", "Manager", "Un manager valide le télétravail"],
      ["admin", "Collaborateur", "perdra l'accès à l'administration"],
      ["manager", "Collaborateur", "ne pourra plus valider le télétravail"],
    ] as const)("warns a %s becoming %s", async (from, to, effect) => {
      edit({ ...marie, role: from });
      await pick(to);
      const note = screen.getByRole("note");
      expect(note).toHaveTextContent(`Marie passera de`);
      expect(note).toHaveTextContent(`à ${to}.`);
      expect(note).toHaveTextContent(effect);
      expect(note).toHaveTextContent("Marie en sera prévenu(e).");
    });

    it("hides the warning when the old role is picked again", async () => {
      edit(marie);
      await pick("Manager");
      await pick("Collaborateur");
      expect(screen.queryByRole("note")).not.toBeInTheDocument();
    });
  });
});
