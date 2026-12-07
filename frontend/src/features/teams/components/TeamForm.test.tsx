import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { TeamForm } from "./TeamForm";

const paul = {
  id: "m1",
  email: "paul@primebank.fr",
  first_name: "Paul",
  last_name: "Martin",
  role: "manager" as const,
  is_active: true,
};

describe("TeamForm", () => {
  beforeAll(() => {
    // jsdom lacks these browser APIs; the Radix select needs them.
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.scrollIntoView = () => {};
  });

  it("lets an admin choose the manager", async () => {
    const onSubmit = vi.fn();
    render(
      <TeamForm
        managers={[paul]}
        canChooseManager
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.type(screen.getByLabelText(/Nom de l'équipe/), "Support");
    await userEvent.click(screen.getByRole("combobox"));
    await userEvent.click(
      await screen.findByRole("option", { name: "Paul Martin" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(onSubmit.mock.calls[0][0]).toEqual({
      name: "Support",
      description: "",
      manager_id: "m1",
    });
  });

  it("requires a name and a manager", async () => {
    const onSubmit = vi.fn();
    render(
      <TeamForm
        managers={[paul]}
        canChooseManager
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(
      await screen.findByText("Le nom doit contenir au moins 2 caractères"),
    ).toBeInTheDocument();
    expect(screen.getByText("Choisissez un manager")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("shows the manager read-only to the others", () => {
    render(
      <TeamForm
        managers={[]}
        canChooseManager={false}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByText("Non renseigné")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("blocks the button while saving and can be cancelled", async () => {
    const onCancel = vi.fn();
    render(
      <TeamForm
        managers={[]}
        canChooseManager={false}
        managerName="Paul Martin"
        submitting
        onSubmit={vi.fn()}
        onCancel={onCancel}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Enregistrement…" }),
    ).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(onCancel).toHaveBeenCalledOnce();
  });
});
