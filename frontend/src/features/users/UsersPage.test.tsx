import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeToken } from "@/test/fake-token";
import {
  json,
  marie,
  mockedFetch,
  page,
  renderPage,
} from "@/test/fixtures/users";

import type { User } from "./types";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));

const counts = (over: Record<string, unknown> = {}) => ({
  total: 0,
  active: 0,
  inactive: 0,
  by_role: { admin: 0, manager: 0, employee: 0 },
  ...over,
});

async function openCreateDialog() {
  mockedFetch.mockImplementation(async (_path, init) =>
    init?.method === "POST" ? json(marie, 201) : json(page([])),
  );
  renderPage();
  await screen.findByText("Aucun utilisateur pour l'instant");
  await userEvent.click(
    screen.getAllByRole("button", { name: /Ajouter un utilisateur/ })[0],
  );
  const dialog = await screen.findByRole("dialog");
  await userEvent.type(within(dialog).getByLabelText("Prénom"), "Marie");
  await userEvent.type(within(dialog).getByLabelText("Nom"), "Dupont");
  await userEvent.type(
    within(dialog).getByLabelText("Adresse e-mail"),
    "marie.dupont@primebank.fr",
  );
  return dialog;
}

function postedBody() {
  const call = mockedFetch.mock.calls.find(
    ([, init]) => init?.method === "POST",
  );
  return JSON.parse(call![1]!.body as string);
}

describe("UsersPage", () => {
  beforeEach(() => {
    sessionStorage.setItem("tm.access", fakeToken("admin"));
  });
  afterEach(() => {
    mockedFetch.mockReset();
    sessionStorage.clear();
  });

  it("lists the users returned by the API", async () => {
    mockedFetch.mockResolvedValue(json(page([marie])));
    renderPage();
    expect(await screen.findByText("Marie Dupont")).toBeInTheDocument();
    expect(screen.getByText("Finance")).toBeInTheDocument();
    expect(screen.getByText("Actif")).toBeInTheDocument();
    expect(mockedFetch).toHaveBeenCalledWith(
      "/v1/users/?page=1&ordering=last_name",
    );
  });

  it("lets an admin export the data of a person", async () => {
    mockedFetch.mockImplementation(async (path) =>
      String(path).includes("personal-data")
        ? json({}, 500)
        : json(page([marie])),
    );
    renderPage();
    await userEvent.click(
      await screen.findByRole("button", { name: "Actions pour Marie Dupont" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Exporter les données" }),
    );
    await waitFor(() =>
      expect(mockedFetch).toHaveBeenCalledWith(
        `/v1/users/${marie.id}/personal-data/`,
      ),
    );
  });

  it("does not offer the export to a manager", async () => {
    sessionStorage.setItem("tm.access", fakeToken("manager"));
    mockedFetch.mockResolvedValue(json(page([marie])));
    renderPage();
    await userEvent.click(
      await screen.findByRole("button", { name: "Actions pour Marie Dupont" }),
    );
    expect(
      await screen.findByRole("menuitem", { name: "Modifier" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("menuitem", { name: "Exporter les données" }),
    ).not.toBeInTheDocument();
  });

  it("shows an error with a retry button", async () => {
    mockedFetch.mockResolvedValueOnce(json({}, 500));
    renderPage();
    expect(
      await screen.findByText("La liste n'a pas pu être chargée."),
    ).toBeInTheDocument();
    mockedFetch.mockResolvedValueOnce(json(page([marie])));
    await userEvent.click(screen.getByRole("button", { name: /Réessayer/ }));
    expect(await screen.findByText("Marie Dupont")).toBeInTheDocument();
  });

  it("hands the search to the API instead of filtering the page", async () => {
    mockedFetch.mockImplementation(async (path) =>
      String(path).includes("search=") ? json(page([])) : json(page([marie])),
    );
    renderPage();
    await screen.findByText("Marie Dupont");
    await userEvent.type(
      screen.getByRole("searchbox", { name: /Rechercher/ }),
      "inconnu",
    );
    await waitFor(() =>
      expect(mockedFetch).toHaveBeenLastCalledWith(
        "/v1/users/?page=1&ordering=last_name&search=inconnu",
      ),
    );
    expect(await screen.findByText("Aucun résultat")).toBeInTheDocument();
  });

  it("asks the API for the selected role", async () => {
    mockedFetch.mockResolvedValue(json(page([marie])));
    renderPage();
    await screen.findByText("Marie Dupont");
    await userEvent.click(screen.getByRole("button", { name: /Managers/ }));
    await waitFor(() =>
      expect(mockedFetch).toHaveBeenLastCalledWith(
        "/v1/users/?page=1&ordering=last_name&role=manager",
      ),
    );
  });

  it("shows the counters given by the server, not the loaded page", async () => {
    mockedFetch.mockResolvedValue(
      json({
        count: 607,
        next: null,
        previous: null,
        results: [marie],
        counts: counts({
          total: 607,
          active: 581,
          inactive: 27,
          by_role: { admin: 3, manager: 24, employee: 580 },
        }),
      }),
    );
    renderPage();
    await screen.findByText("Marie Dupont");
    expect(screen.getByText("581")).toBeInTheDocument();
    expect(screen.getByText("27")).toBeInTheDocument();
    expect(screen.getAllByText("607")).toHaveLength(2);
    expect(screen.getAllByText("24")).toHaveLength(2);
  });

  it("creates a user and reloads the list", async () => {
    mockedFetch
      .mockResolvedValueOnce(json(page([])))
      .mockResolvedValueOnce(json(marie, 201))
      .mockResolvedValueOnce(json(page([marie])));
    renderPage();
    await screen.findByText("Aucun utilisateur pour l'instant");
    await userEvent.click(
      screen.getAllByRole("button", { name: /Ajouter un utilisateur/ })[0],
    );
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Prénom"), "Marie");
    await userEvent.type(within(dialog).getByLabelText("Nom"), "Dupont");
    await userEvent.type(
      within(dialog).getByLabelText("Adresse e-mail"),
      "marie.dupont@primebank.fr",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Ajouter l'utilisateur" }),
    );
    await waitFor(() =>
      expect(mockedFetch).toHaveBeenCalledWith(
        "/v1/users/",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    expect(await screen.findByText("Marie Dupont")).toBeInTheDocument();
  });

  it("sends the initial password typed by the admin", async () => {
    const dialog = await openCreateDialog();
    await userEvent.type(
      within(dialog).getByLabelText(/Mot de passe initial/),
      "Bienvenue-2026",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Ajouter l'utilisateur" }),
    );
    await waitFor(() =>
      expect(postedBody()).toHaveProperty("password", "Bienvenue-2026"),
    );
  });

  it("generates an initial password and shows it", async () => {
    const dialog = await openCreateDialog();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Générer" }),
    );
    const input = within(dialog).getByLabelText(
      /Mot de passe initial/,
    ) as HTMLInputElement;
    expect(input.type).toBe("text");
    expect(input.value).toHaveLength(16);
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Ajouter l'utilisateur" }),
    );
    await waitFor(() =>
      expect(postedBody()).toHaveProperty("password", input.value),
    );
  });

  it("leaves the password out when the field is empty", async () => {
    const dialog = await openCreateDialog();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Ajouter l'utilisateur" }),
    );
    await waitFor(() => expect(postedBody()).toHaveProperty("email"));
    expect(postedBody()).not.toHaveProperty("password");
  });

  it("refuses a too short initial password", async () => {
    const dialog = await openCreateDialog();
    await userEvent.type(
      within(dialog).getByLabelText(/Mot de passe initial/),
      "court",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Ajouter l'utilisateur" }),
    );
    expect(
      await within(dialog).findByText("12 caractères minimum."),
    ).toBeInTheDocument();
    expect(
      mockedFetch.mock.calls.some(([, init]) => init?.method === "POST"),
    ).toBe(false);
  });

  it("asks for confirmation before deactivating", async () => {
    mockedFetch.mockResolvedValue(json(page([marie])));
    renderPage();
    await screen.findByText("Marie Dupont");
    await userEvent.click(
      screen.getByRole("button", { name: "Actions pour Marie Dupont" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: /Désactiver/ }),
    );
    expect(
      await screen.findByRole("heading", { name: "Désactiver Marie Dupont ?" }),
    ).toBeInTheDocument();
  });

  it("deactivates a user once confirmed", async () => {
    mockedFetch.mockImplementation(async (_path, init) =>
      init?.method === "DELETE"
        ? new Response(null, { status: 204 })
        : json(page([marie])),
    );
    renderPage();
    await screen.findByText("Marie Dupont");
    await userEvent.click(
      screen.getByRole("button", { name: "Actions pour Marie Dupont" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: /Désactiver/ }),
    );
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Désactiver" }),
    );
    await waitFor(() =>
      expect(mockedFetch).toHaveBeenCalledWith("/v1/users/u1/", {
        method: "DELETE",
        body: undefined,
      }),
    );
  });

  it("shows why the server refuses a deactivation", async () => {
    const message = "C'est le dernier administrateur actif.";
    const shown = vi.spyOn(toast, "error");
    mockedFetch.mockImplementation(async (_path, init) =>
      init?.method === "DELETE"
        ? new Response(JSON.stringify({ error: { message } }), { status: 400 })
        : json(page([marie])),
    );
    renderPage();
    await userEvent.click(
      await screen.findByRole("button", { name: "Actions pour Marie Dupont" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: /Désactiver/ }),
    );
    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Désactiver",
      }),
    );
    await waitFor(() => expect(shown).toHaveBeenCalledWith(message));
  });

  it("keeps the list on screen while it is read again", async () => {
    let lists = 0;
    mockedFetch.mockImplementation(async (_path, init) => {
      if (init?.method === "DELETE") return new Response(null, { status: 204 });
      lists += 1;
      // The second reading never ends: what stays on screen is the first one.
      return lists === 1
        ? json(page([marie]))
        : new Promise<Response>(() => {});
    });
    renderPage();
    await screen.findByText("Marie Dupont");
    await userEvent.click(
      screen.getByRole("button", { name: "Actions pour Marie Dupont" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: /Désactiver/ }),
    );
    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Désactiver",
      }),
    );

    await waitFor(() => expect(lists).toBe(2));
    expect(screen.getByText("Marie Dupont")).toBeInTheDocument();
    expect(screen.queryByLabelText("Chargement")).not.toBeInTheDocument();
  });

  it("edits a user, e-mail included", async () => {
    mockedFetch.mockImplementation(async (_path, init) =>
      init?.method === "PATCH"
        ? json({ ...marie, phone: "0601020304" })
        : json(page([marie])),
    );
    renderPage();
    await screen.findByText("Marie Dupont");
    await userEvent.click(
      screen.getByRole("button", { name: "Actions pour Marie Dupont" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: /Modifier/ }),
    );
    const dialog = await screen.findByRole("dialog");
    const email = within(dialog).getByLabelText("Adresse e-mail");
    await userEvent.clear(email);
    await userEvent.type(email, "marie.martin@primebank.fr");
    expect(
      within(dialog).queryByLabelText(/Mot de passe initial/),
    ).not.toBeInTheDocument();
    await userEvent.type(
      within(dialog).getByLabelText(/Téléphone/),
      "0601020304",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: /Enregistrer/ }),
    );
    await waitFor(() =>
      expect(mockedFetch).toHaveBeenCalledWith(
        "/v1/users/u1/",
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
    const body = JSON.parse(
      mockedFetch.mock.calls.find(([, init]) => init?.method === "PATCH")![1]!
        .body as string,
    );
    expect(body).toMatchObject({ email: "marie.martin@primebank.fr" });
    expect(body).not.toHaveProperty("password");
  });

  it("sends neither the e-mail nor the role for a manager", async () => {
    sessionStorage.setItem("tm.access", fakeToken("manager"));
    mockedFetch.mockImplementation(async (_path, init) =>
      init?.method === "PATCH" ? json(marie) : json(page([marie])),
    );
    renderPage();
    await userEvent.click(
      await screen.findByRole("button", { name: "Actions pour Marie Dupont" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: /Modifier/ }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: /Enregistrer/ }),
    );
    const sent = () =>
      mockedFetch.mock.calls.find(([, init]) => init?.method === "PATCH");
    await waitFor(() => expect(sent()).toBeDefined());
    const body = JSON.parse(String(sent()![1]!.body));
    expect(body).toMatchObject({ first_name: "Marie" });
    expect(body).not.toHaveProperty("email");
    expect(body).not.toHaveProperty("role");
  });

  it("asks the API to sort when a column header is clicked", async () => {
    mockedFetch.mockImplementation(async () => json(page([marie])));
    renderPage();
    await screen.findByText("Marie Dupont");
    await userEvent.click(screen.getByRole("button", { name: /Nom/ }));
    await waitFor(() =>
      expect(mockedFetch).toHaveBeenLastCalledWith(
        "/v1/users/?page=1&ordering=-last_name",
      ),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: /Statut/ }),
    );
    await waitFor(() =>
      expect(mockedFetch).toHaveBeenLastCalledWith(
        "/v1/users/?page=1&ordering=is_active",
      ),
    );
  });

  it("moves to the next page", async () => {
    mockedFetch.mockImplementation(async () =>
      json({ count: 30, next: "page=2", previous: null, results: [marie] }),
    );
    renderPage();
    await screen.findByText("Marie Dupont");
    await userEvent.click(screen.getByRole("button", { name: /suivante/i }));
    await waitFor(() =>
      expect(mockedFetch).toHaveBeenLastCalledWith(
        "/v1/users/?page=2&ordering=last_name",
      ),
    );
  });
  it("keeps the role tab selected and lets the API narrow the list", async () => {
    const paul: User = {
      ...marie,
      id: "u2",
      email: "paul.martin@primebank.fr",
      first_name: "Paul",
      last_name: "Martin",
      role: "manager",
      is_active: false,
    };
    mockedFetch.mockImplementation(async (path) =>
      String(path).includes("role=manager")
        ? json(page([paul]))
        : json({
            count: 2,
            next: null,
            previous: null,
            results: [marie, paul],
          }),
    );
    renderPage();
    await screen.findByText("Marie Dupont");
    expect(
      screen.getByText("2 utilisateurs affichés sur 2"),
    ).toBeInTheDocument();

    const filters = screen.getByRole("group", { name: "Filtrer par rôle" });
    await userEvent.click(
      within(filters).getByRole("button", { name: /Managers/ }),
    );

    expect(await screen.findByText("Paul Martin")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByText("Marie Dupont")).not.toBeInTheDocument(),
    );
    expect(
      within(filters).getByRole("button", { name: /Managers/ }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("says how many rows are shown out of the total", async () => {
    mockedFetch.mockResolvedValue(
      json({ count: 30, next: "page=2", previous: null, results: [marie] }),
    );
    renderPage();
    await screen.findByText("Marie Dupont");
    expect(
      screen.getByText(/1 utilisateur affiché sur 30 · page 1 sur 2/),
    ).toBeInTheDocument();
  });
});
