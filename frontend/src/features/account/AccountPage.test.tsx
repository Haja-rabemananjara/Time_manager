import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";

import { AccountPage } from "./AccountPage";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

const me = {
  id: "u1",
  email: "lauren@primebank.fr",
  first_name: "Lauren",
  last_name: "Ambassa",
  phone: "",
  role: "manager",
  pole: "technical",
  is_active: true,
  avatar: null,
  date_joined: "2026-10-01T08:00:00Z",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

describe("AccountPage", () => {
  afterEach(() => mockedFetch.mockReset());

  it("shows the profile of the signed-in user", async () => {
    mockedFetch.mockResolvedValue(json(me));
    render(<AccountPage />);
    expect(await screen.findByText("Lauren Ambassa")).toBeInTheDocument();
    expect(screen.getByText("Manager")).toBeInTheDocument();
    expect(screen.getByText("Technique")).toBeInTheDocument();
  });

  it("saves the personal details", async () => {
    mockedFetch
      .mockResolvedValueOnce(json(me))
      .mockResolvedValueOnce(json({ ...me, phone: "0601020304" }));
    render(<AccountPage />);
    await userEvent.type(
      await screen.findByLabelText(/Téléphone/),
      "0601020304",
    );
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() =>
      expect(mockedFetch).toHaveBeenLastCalledWith(
        "/v1/users/me/",
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
  });

  it("checks that the new passwords match", async () => {
    mockedFetch.mockResolvedValue(json(me));
    render(<AccountPage />);
    await userEvent.type(
      await screen.findByLabelText("Mot de passe actuel"),
      "ancien",
    );
    await userEvent.type(
      screen.getByLabelText("Nouveau mot de passe"),
      "un-nouveau-mot-de-passe",
    );
    await userEvent.type(
      screen.getByLabelText("Confirmer le nouveau mot de passe"),
      "autre-chose-encore",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Changer le mot de passe" }),
    );
    expect(
      await screen.findByText("Les deux mots de passe ne correspondent pas."),
    ).toBeInTheDocument();
  });

  it("explains a wrong current password", async () => {
    mockedFetch
      .mockResolvedValueOnce(json(me))
      .mockResolvedValueOnce(
        json({ old_password: "Current password is incorrect." }, 400),
      );
    render(<AccountPage />);
    await userEvent.type(
      await screen.findByLabelText("Mot de passe actuel"),
      "faux",
    );
    await userEvent.type(
      screen.getByLabelText("Nouveau mot de passe"),
      "un-nouveau-mot-de-passe",
    );
    await userEvent.type(
      screen.getByLabelText("Confirmer le nouveau mot de passe"),
      "un-nouveau-mot-de-passe",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Changer le mot de passe" }),
    );
    expect(
      await screen.findByText("Mot de passe actuel incorrect."),
    ).toBeInTheDocument();
  });
});
