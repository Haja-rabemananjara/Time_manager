import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { Role } from "@/features/auth/jwt";
import { apiFetch } from "@/lib/api-client";
import { fakeToken } from "@/test/fake-token";

import TeamsListPage from "./TeamsListPage";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

const amina = {
  id: "u1",
  email: "amina.diallo@pb.fr",
  first_name: "Amina",
  last_name: "Diallo",
};
const fatou = {
  id: "u2",
  email: "fatou.simon@pb.fr",
  first_name: "Fatou",
  last_name: "Simon",
};
const awa = {
  id: "u3",
  email: "awa.camara@pb.fr",
  first_name: "Awa",
  last_name: "Camara",
};

const team = (id: string, name: string, member_count: number) => ({
  id,
  name,
  description: "",
  manager: amina,
  member_count,
  created_at: "2026-10-01T09:00:00Z",
});
const account = (person: typeof amina, role: Role) => ({
  ...person,
  phone: "",
  role,
  pole: "",
  is_active: true,
  avatar: null,
  date_joined: "",
});
const membership = (person: typeof amina) => ({
  id: `m-${person.id}`,
  user: person,
  joined_at: "2026-10-01",
  left_at: null,
});
const page = <T,>(results: T[]) => ({
  count: results.length,
  next: null,
  previous: null,
  results,
});
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

function backend() {
  mockedFetch.mockImplementation(async (input, init) => {
    const path = String(input);
    if (path.startsWith("/v1/teams/?")) {
      return json(
        page([team("t1", "Agence Opéra", 2), team("t2", "Support", 0)]),
      );
    }
    if (path === "/v1/teams/t1/members/" && init?.method === "POST") {
      return json(membership(awa), 201);
    }
    if (path === "/v1/teams/t1/members/") {
      return json([membership(amina), membership(fatou)]);
    }
    if (path === "/v1/teams/t2/members/") return json([]);
    if (path.startsWith("/v1/contracts/?")) {
      return json(
        page([
          {
            id: "c2",
            user: fatou,
            weekly_hours: "35.00",
            start_date: "2026-01-01",
            end_date: null,
          },
        ]),
      );
    }
    if (path.startsWith("/v1/users/?")) {
      return json(
        page([
          account(amina, "manager"),
          account(fatou, "employee"),
          account(awa, "employee"),
        ]),
      );
    }
    return json({}, 404);
  });
}

function renderPage(
  role: Role,
  setup: () => void = backend,
  path = "/equipes",
) {
  sessionStorage.setItem("tm.access", fakeToken(role));
  setup();
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <TeamsListPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("TeamsListPage", () => {
  beforeAll(() => {
    // cmdk scrolls the active option into view; jsdom has no layout.
    Element.prototype.scrollIntoView ??= () => {};
  });

  beforeEach(() => mockedFetch.mockReset());

  it("lists the teams with their figures and the first team's members", async () => {
    renderPage("admin");

    expect(
      await screen.findByRole("button", { name: /Agence Opéra/ }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Taille moyenne")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Sans membre/ }),
    ).toBeInTheDocument();

    const panel = screen.getByRole("complementary", {
      name: "Équipe Agence Opéra",
    });
    expect(await within(panel).findByText("Fatou Simon")).toBeInTheDocument();
    expect(
      await within(panel).findByText(/^35.h · fatou\.simon@pb\.fr$/),
    ).toBeInTheDocument();
  });

  it("lets an admin create and delete teams", async () => {
    renderPage("admin");

    expect(
      await screen.findByRole("link", { name: /Nouvelle équipe/ }),
    ).toHaveAttribute("href", "/equipes/nouvelle");
    expect(
      await screen.findByRole("button", { name: /Supprimer l'équipe/ }),
    ).toBeInTheDocument();
  });

  it("hides creation and deletion from a manager", async () => {
    renderPage("manager");

    await screen.findByRole("button", { name: /Agence Opéra/ });
    expect(
      screen.queryByRole("link", { name: /Nouvelle équipe/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Supprimer l'équipe/ }),
    ).not.toBeInTheDocument();
  });

  it("shows the team picked in the list", async () => {
    renderPage("manager");

    await userEvent.click(
      await screen.findByRole("button", { name: /Support/ }),
    );

    const panel = screen.getByRole("complementary", { name: "Équipe Support" });
    expect(
      await within(panel).findByText("Aucun membre pour le moment."),
    ).toBeInTheDocument();
  });

  it("opens on the team named in the address, on its page of the list", async () => {
    const many = Array.from({ length: 20 }, (_, index) =>
      team(`n${index}`, `Agence ${index}`, 0),
    );
    const setup = () =>
      mockedFetch.mockImplementation(async (path) =>
        String(path).startsWith("/v1/teams/?")
          ? json(page(many))
          : json(String(path).includes("/members/") ? [] : page([])),
      );
    renderPage("admin", setup, "/equipes?equipe=n17");

    expect(
      await screen.findByRole("complementary", { name: "Équipe Agence 17" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Agence 17/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByText("2 / 2")).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "Page précédente" }),
    );
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
  });

  it("filters the teams by name", async () => {
    renderPage("admin");
    await screen.findByRole("button", { name: /Agence Opéra/ });

    await userEvent.type(
      screen.getByRole("searchbox", { name: /Rechercher une équipe/ }),
      "supp",
    );

    expect(
      screen.queryByRole("button", { name: /Agence Opéra/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Support/ })).toBeInTheDocument();
  });

  it("adds a member who is not in the team yet", async () => {
    renderPage("manager");
    const panel = await screen.findByRole("complementary", {
      name: "Équipe Agence Opéra",
    });
    await within(panel).findByText("Fatou Simon");

    await userEvent.click(
      within(panel).getByRole("button", { name: /Ajouter des membres/ }),
    );
    await userEvent.click(
      await screen.findByRole("option", { name: /Awa Camara/ }),
    );

    await waitFor(() =>
      expect(mockedFetch).toHaveBeenCalledWith("/v1/teams/t1/members/", {
        method: "POST",
        body: JSON.stringify({ user_id: "u3" }),
      }),
    );
  });

  it("asks before removing a member, then removes them", async () => {
    renderPage("manager");
    const panel = await screen.findByRole("complementary", {
      name: "Équipe Agence Opéra",
    });

    await userEvent.click(
      await within(panel).findByRole("button", {
        name: "Retirer Fatou Simon de l'équipe",
      }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Retirer Fatou Simon de l'équipe ?",
    });
    expect(mockedFetch).not.toHaveBeenCalledWith(
      "/v1/teams/t1/members/u2/",
      expect.anything(),
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Retirer" }),
    );

    await waitFor(() =>
      expect(mockedFetch).toHaveBeenCalledWith("/v1/teams/t1/members/u2/", {
        method: "DELETE",
      }),
    );
  });

  it("keeps the member when the removal is cancelled", async () => {
    renderPage("manager");
    const panel = await screen.findByRole("complementary", {
      name: "Équipe Agence Opéra",
    });
    await userEvent.click(
      await within(panel).findByRole("button", {
        name: "Retirer Fatou Simon de l'équipe",
      }),
    );
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Annuler" }),
    );

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(mockedFetch).not.toHaveBeenCalledWith(
      "/v1/teams/t1/members/u2/",
      expect.anything(),
    );
  });

  it("offers a retry when the teams cannot be loaded", async () => {
    renderPage("admin", () =>
      mockedFetch.mockImplementation(async () => json({}, 500)),
    );

    expect(
      await screen.findByRole("button", { name: "Réessayer" }),
    ).toBeInTheDocument();
  });
});
