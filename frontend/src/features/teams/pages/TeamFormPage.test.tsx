import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Role } from "@/features/auth/jwt";
import { apiFetch } from "@/lib/api-client";
import { fakeToken } from "@/test/fake-token";

import TeamFormPage from "./TeamFormPage";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

const amina = {
  id: "u1",
  email: "amina.diallo@pb.fr",
  first_name: "Amina",
  last_name: "Diallo",
};
const opera = {
  id: "t1",
  name: "Agence Opéra",
  description: "Réseau Île-de-France",
  manager: amina,
  member_count: 2,
  created_at: "2026-10-01T09:00:00Z",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

function renderAt(path: string, role: Role) {
  sessionStorage.setItem("tm.access", fakeToken(role));
  mockedFetch.mockImplementation(async (input, init) => {
    const url = String(input);
    if (url === "/v1/teams/t1/" && init?.method === "PATCH") {
      return json(opera);
    }
    if (url === "/v1/teams/t1/") return json(opera);
    if (url.startsWith("/v1/users/?")) {
      return json({ count: 0, next: null, previous: null, results: [] });
    }
    return json({}, 404);
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/equipes" element={<p>Liste des équipes</p>} />
          <Route path="/manager" element={<p>Gestion de l'équipe</p>} />
          <Route path="/equipes/nouvelle" element={<TeamFormPage />} />
          <Route path="/equipes/:id/modifier" element={<TeamFormPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("TeamFormPage", () => {
  beforeEach(() => mockedFetch.mockReset());

  it("lets a manager rename their team without changing its manager", async () => {
    renderAt("/equipes/t1/modifier", "manager");

    const name = await screen.findByLabelText(/Nom de l'équipe/);
    expect(screen.getByText(/Seul un administrateur/)).toBeInTheDocument();
    await userEvent.clear(name);
    await userEvent.type(name, "Agence Opéra Paris");
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

    await waitFor(() =>
      expect(mockedFetch).toHaveBeenCalledWith("/v1/teams/t1/", {
        method: "PATCH",
        body: JSON.stringify({
          name: "Agence Opéra Paris",
          description: "Réseau Île-de-France",
          manager_id: "u1",
        }),
      }),
    );
    expect(await screen.findByText("Gestion de l'équipe")).toBeInTheDocument();
  });

  it("refuses a name that is too short", async () => {
    renderAt("/equipes/nouvelle", "admin");

    await userEvent.type(await screen.findByLabelText(/Nom de l'équipe/), "A");
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

    expect(
      await screen.findByText("Le nom doit contenir au moins 2 caractères"),
    ).toBeInTheDocument();
    expect(screen.getByText("Choisissez un manager")).toBeInTheDocument();
  });

  it("goes back to the list on cancel", async () => {
    renderAt("/equipes/nouvelle", "admin");

    await userEvent.click(
      await screen.findByRole("button", { name: "Annuler" }),
    );

    expect(await screen.findByText("Liste des équipes")).toBeInTheDocument();
  });
});
