import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import { queryWrapper } from "@/test/query";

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
  pole: "it",
  is_active: true,
  avatar: null,
  date_joined: "2026-10-01T08:00:00Z",
};

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/profil"]}>
      <Routes>
        <Route path="/profil" element={<AccountPage />} />
        <Route path="/connexion" element={<p>Page de connexion</p>} />
      </Routes>
    </MemoryRouter>,
    { wrapper: queryWrapper() },
  );

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

const contract = {
  id: "c1",
  weekly_hours: "35.00",
  start_date: "2026-01-01",
  end_date: null,
};

/**
 * Answers the contract request on its own, then hands out the given
 * responses in order to every other call (profile, save, password...).
 */
function routeFetch(...responses: Response[]) {
  mockedFetch.mockImplementation(async (url) => {
    if (String(url).startsWith("/v1/contracts/")) {
      return json({
        count: 1,
        next: null,
        previous: null,
        results: [contract],
      });
    }
    const next = responses.length > 1 ? responses.shift() : undefined;
    return next ?? responses[0].clone();
  });
}

/** The date written next to this label. */
const dateOf = (label: string) =>
  screen.getByText(label).nextElementSibling as HTMLElement;

async function fillPasswordForm(current: string, next: string, repeat: string) {
  await userEvent.type(
    await screen.findByLabelText("Mot de passe actuel"),
    current,
  );
  await userEvent.type(screen.getByLabelText("Nouveau mot de passe"), next);
  await userEvent.type(
    screen.getByLabelText("Confirmer le nouveau mot de passe"),
    repeat,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Changer le mot de passe" }),
  );
}

describe("AccountPage", () => {
  afterEach(() => mockedFetch.mockReset());

  it("shows the profile of the signed-in user", async () => {
    routeFetch(json(me));
    renderPage();
    expect(await screen.findByText("Lauren Ambassa")).toBeInTheDocument();
    expect(screen.getByText("Manager")).toBeInTheDocument();
    expect(screen.getByText("IT")).toBeInTheDocument();
  });

  it("shows the current contract in read-only mode", async () => {
    routeFetch(json(me));
    renderPage();
    expect(await screen.findByText("35 h")).toBeInTheDocument();
    expect(dateOf("Début du contrat")).toHaveTextContent("1 janvier 2026");
    expect(screen.getByText("En cours")).toBeInTheDocument();
    expect(mockedFetch).toHaveBeenCalledWith(
      expect.stringContaining("/v1/contracts/?user=u1"),
    );
  });

  it("gives the start of the first contract as the arrival", async () => {
    const first = {
      id: "c0",
      weekly_hours: "28.00",
      start_date: "2019-03-04",
      end_date: "2025-12-31",
    };
    mockedFetch.mockImplementation(async (url) =>
      String(url).startsWith("/v1/contracts/")
        ? json({ count: 2, next: null, results: [contract, first] })
        : json(me),
    );
    renderPage();
    expect(await screen.findByText("4 mars 2019")).toBe(dateOf("Arrivée"));
    expect(dateOf("Début du contrat")).toHaveTextContent("1 janvier 2026");
  });

  it("says so when there is no contract", async () => {
    mockedFetch.mockImplementation(async (url) =>
      String(url).startsWith("/v1/contracts/")
        ? json({ count: 0, next: null, previous: null, results: [] })
        : json(me),
    );
    renderPage();
    expect(
      await screen.findByText("Aucun contrat enregistré pour l'instant."),
    ).toBeInTheDocument();
    // The account may be much younger than the person's arrival: say which it is.
    expect(dateOf("Compte créé")).toHaveTextContent("1 octobre 2026");
    expect(screen.queryByText("Arrivée")).not.toBeInTheDocument();
  });

  it("explains when the contract cannot be loaded", async () => {
    mockedFetch.mockImplementation(async (url) =>
      String(url).startsWith("/v1/contracts/") ? json({}, 500) : json(me),
    );
    renderPage();
    expect(
      await screen.findByText("Le contrat n'a pas pu être chargé."),
    ).toBeInTheDocument();
  });

  it("saves the personal details", async () => {
    routeFetch(json(me), json({ ...me, phone: "0601020304" }));
    renderPage();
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
    routeFetch(json(me));
    renderPage();
    await fillPasswordForm(
      "ancien",
      "un-nouveau-mot-de-passe",
      "autre-chose-encore",
    );
    expect(
      await screen.findByText("Les deux mots de passe ne correspondent pas."),
    ).toBeInTheDocument();
  });

  it("explains a wrong current password", async () => {
    routeFetch(
      json(me),
      json({ old_password: "Current password is incorrect." }, 400),
    );
    renderPage();
    await fillPasswordForm(
      "faux",
      "un-nouveau-mot-de-passe",
      "un-nouveau-mot-de-passe",
    );
    expect(
      await screen.findByText("Mot de passe actuel incorrect."),
    ).toBeInTheDocument();
  });

  it("says that the other devices are signed out with the new password", async () => {
    const shown = vi.spyOn(toast, "success");
    routeFetch(json(me), new Response(null, { status: 204 }));
    renderPage();
    await fillPasswordForm(
      "ancien",
      "un-nouveau-mot-de-passe",
      "un-nouveau-mot-de-passe",
    );
    await waitFor(() =>
      expect(shown).toHaveBeenCalledWith(
        "Votre mot de passe a été modifié. Vos autres appareils sont déconnectés.",
      ),
    );
    expect(screen.getByLabelText("Mot de passe actuel")).toHaveValue("");
  });

  it("deletes the account only after the e-mail is typed", async () => {
    routeFetch(json(me), new Response(null, { status: 204 }));
    renderPage();
    await userEvent.click(
      await screen.findByRole("button", { name: "Supprimer mon compte" }),
    );
    const confirm = screen.getByRole("button", {
      name: "Supprimer définitivement",
    });
    expect(confirm).toBeDisabled();
    await userEvent.type(
      screen.getByLabelText("lauren@primebank.fr"),
      "lauren@primebank.fr",
    );
    await userEvent.click(confirm);
    expect(mockedFetch).toHaveBeenLastCalledWith("/v1/users/me/", {
      method: "DELETE",
    });
    expect(await screen.findByText("Page de connexion")).toBeInTheDocument();
  });
});
