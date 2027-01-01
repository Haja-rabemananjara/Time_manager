import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render as renderDom,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  absence,
  ana,
  body,
  leo,
  mockedFetch,
  page,
  signIn,
  slot,
} from "@/test/fixtures/planning";

import { PlanningPage } from "./PlanningPage";
import type { Absence, Schedule } from "./types";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));

/** A fresh cache per render: no test inherits another one's team. */
const render = (ui: ReactNode) =>
  renderDom(
    <MemoryRouter>
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        {ui}
      </QueryClientProvider>
    </MemoryRouter>,
  );

const team = (id: string, name: string) => ({
  id,
  name,
  description: "",
  manager: {
    id: "u1",
    email: "lauren@primebank.fr",
    first_name: "Lauren",
    last_name: "Mout",
    role: "manager",
    is_active: true,
  },
  member_count: 1,
  created_at: "",
});

type Backend = {
  slots?: Schedule[];
  absences?: Absence[];
  /** Members returned for any team, as the users API spells them. */
  people?: unknown[];
  /** Teams of the viewer. One is made up as soon as there are members. */
  teams?: unknown[];
  failSchedules?: boolean;
  write?: (path: string, init?: RequestInit) => Response;
};

function backend({
  slots = [],
  absences = [],
  people = [],
  teams,
  failSchedules = false,
  write,
}: Backend) {
  const owned = teams ?? (people.length ? [team("t1", "Équipe A")] : []);
  mockedFetch.mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method && init.method !== "GET") {
      return write ? write(path, init) : new Response(null, { status: 204 });
    }
    if (path.startsWith("/v1/schedules/")) {
      return failSchedules ? new Response(null, { status: 500 }) : page(slots);
    }
    if (path.startsWith("/v1/leave-requests/")) return page([]);
    if (path.startsWith("/v1/absences/")) return page(absences);
    const members = /^\/v1\/teams\/([^/]+)\/members\/$/.exec(path);
    if (members) {
      return body(
        people.map((user, index) => ({
          id: `m-${members[1]}-${index}`,
          user,
          joined_at: "2026-01-01",
          left_at: null,
        })),
      );
    }
    if (path.startsWith("/v1/teams/")) return page(owned);
    return new Response(null, { status: 404 });
  });
}

const calledPaths = () => mockedFetch.mock.calls.map(([path]) => path);

describe("PlanningPage", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    vi.setSystemTime(new Date(2026, 9, 20, 10, 0)); // Tuesday 20 October 2026
    // jsdom misses what the Radix select listens to.
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.scrollIntoView = () => {};
  });

  afterEach(() => {
    vi.useRealTimers();
    mockedFetch.mockReset();
    sessionStorage.clear();
  });

  it.each([
    ["employee", true],
    ["manager", true],
    ["admin", false],
  ] as const)("offers to ask for a leave: %s, %s", async (role, offered) => {
    signIn(role, "u2");
    backend({ slots: [slot] });
    render(<PlanningPage />);
    await screen.findByText("09:00-17:00");
    expect(
      screen.queryAllByRole("button", { name: "Demander un congé" }),
    ).toHaveLength(offered ? 1 : 0);
  });
  it("shows an employee their own week, read only", async () => {
    signIn("employee", "u2");
    backend({ slots: [slot], absences: [absence] });
    render(<PlanningPage />);

    expect(await screen.findByText("09:00-17:00")).toBeInTheDocument();
    const week = screen.getByRole("list", { name: "Semaine jour par jour" });
    expect(within(week).getByText("Bureau")).toBeInTheDocument();
    expect(within(week).getByText("Congés payés")).toBeInTheDocument();
    expect(screen.getByText("Semaine 43")).toBeInTheDocument();
    expect(screen.getByText("19 au 25 octobre 2026")).toBeInTheDocument();
    const summary = screen.getByLabelText("Résumé de la semaine");
    expect(summary).toHaveTextContent("Heures planifiées8 h");
    expect(summary).toHaveTextContent("Jours travaillés1");
    expect(summary).toHaveTextContent("Congés et absences1 j");
    expect(
      screen.queryByRole("link", { name: "Mon équipe" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Ajouter")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Modifier/ }),
    ).not.toBeInTheDocument();
    expect(calledPaths()).toContain(
      "/v1/schedules/?date_from=2026-10-19&date_to=2026-10-25&user=u2&page=1&page_size=100",
    );
    expect(calledPaths().some((path) => path.startsWith("/v1/teams/"))).toBe(
      false,
    );
  });

  it("moves from one week to another", async () => {
    signIn("employee", "u2");
    backend({});
    const user = userEvent.setup();
    render(<PlanningPage />);
    await screen.findAllByText("Rien de prévu");
    expect(screen.getByRole("button", { name: "Aujourd'hui" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Semaine suivante" }));
    expect(await screen.findByText("Semaine 44")).toBeInTheDocument();
    expect(
      calledPaths().some((path) => path.includes("date_from=2026-10-26")),
    ).toBe(true);

    await user.click(screen.getByRole("button", { name: "Aujourd'hui" }));
    expect(await screen.findByText("Semaine 43")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Semaine précédente" }),
    );
    expect(await screen.findByText("Semaine 42")).toBeInTheDocument();
  });

  it("jumps to the week of a date picked in the calendar", async () => {
    signIn("employee", "u2");
    backend({});
    const user = userEvent.setup();
    render(<PlanningPage />);
    await screen.findAllByText("Rien de prévu");

    await user.click(screen.getByRole("button", { name: "Aller à une date" }));
    await user.click(await screen.findByRole("button", { name: /30 octobre/ }));
    expect(await screen.findByText("Semaine 44")).toBeInTheDocument();
  });

  it("offers to retry when the planning cannot be loaded", async () => {
    signIn("employee", "u2");
    backend({ failSchedules: true });
    const user = userEvent.setup();
    render(<PlanningPage />);

    await user.click(await screen.findByRole("button", { name: "Réessayer" }));
    expect(
      mockedFetch.mock.calls.filter(([path]) =>
        path.startsWith("/v1/schedules/"),
      ),
    ).toHaveLength(2);
  });

  it("asks for the members of the team, not for the whole directory", async () => {
    signIn("manager");
    backend({ people: [{ ...ana, role: "employee", is_active: true }] });
    const user = userEvent.setup();
    render(<PlanningPage />);

    await user.click(await screen.findByRole("link", { name: "Mon équipe" }));
    await screen.findByRole("table", { name: "Planning de l'équipe" });
    expect(calledPaths()).toContain("/v1/teams/t1/members/");
    // Nor for the slots of the whole company: they would not fit in a page.
    expect(calledPaths()).toContain(
      "/v1/schedules/?date_from=2026-10-19&date_to=2026-10-25&team=t1&page=1&page_size=100",
    );
    expect(calledPaths().some((path) => path.startsWith("/v1/users/"))).toBe(
      false,
    );
    // A single team needs no picker.
    expect(
      screen.queryByRole("combobox", { name: "Équipe affichée" }),
    ).not.toBeInTheDocument();
  });

  it("lets a manager of several teams switch between them", async () => {
    signIn("manager");
    backend({
      people: [{ ...ana, role: "employee", is_active: true }],
      teams: [team("t1", "Équipe A"), team("t2", "Équipe B")],
    });
    const user = userEvent.setup();
    render(<PlanningPage />);

    await user.click(await screen.findByRole("link", { name: "Mon équipe" }));
    await screen.findByRole("table", { name: "Planning de l'équipe" });

    await user.click(screen.getByRole("combobox", { name: "Équipe affichée" }));
    await user.click(await screen.findByRole("option", { name: "Équipe B" }));
    await waitFor(() =>
      expect(calledPaths()).toContain("/v1/teams/t2/members/"),
    );
    expect(calledPaths().some((path) => path.includes("&team=t2&"))).toBe(true);
  });

  it("lets a manager add a slot for a team member", async () => {
    signIn("manager");
    const writes: [string, RequestInit | undefined][] = [];
    let answer = 409;
    backend({
      people: [{ ...ana, role: "employee", is_active: true }],
      write: (path, init) => {
        writes.push([path, init]);
        return new Response(null, { status: answer });
      },
    });
    const user = userEvent.setup();
    render(<PlanningPage />);

    await user.click(await screen.findByRole("link", { name: "Mon équipe" }));
    const grid = await screen.findByRole("table", {
      name: "Planning de l'équipe",
    });
    expect(within(grid).getByText("Ana Bello")).toBeInTheDocument();

    await user.click(
      within(grid).getByRole("button", {
        name: "Ajouter un créneau pour Ana Bello, mercredi 21 octobre",
      }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText("Planning de Ana Bello."),
    ).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Fin"), {
      target: { value: "12:30" },
    });

    await user.click(within(dialog).getByRole("button", { name: "Ajouter" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Ce créneau chevauche",
    );
    expect(JSON.parse(String(writes[0][1]?.body))).toEqual({
      date: "2026-10-21",
      planned_start: "09:00",
      planned_end: "12:30",
      type: "work",
      work_mode: "office",
      user_id: "u2",
    });

    answer = 201;
    await user.click(within(dialog).getByRole("button", { name: "Ajouter" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(writes).toHaveLength(2);
  });

  it("checks the times before sending anything", async () => {
    signIn("manager");
    backend({ people: [{ ...ana, role: "employee", is_active: true }] });
    const user = userEvent.setup();
    render(<PlanningPage />);

    await user.click(await screen.findByRole("link", { name: "Mon équipe" }));
    const grid = await screen.findByRole("table");
    await user.click(
      within(grid).getByRole("button", {
        name: "Ajouter un créneau pour Ana Bello, lundi 19 octobre",
      }),
    );
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Fin"), {
      target: { value: "08:00" },
    });
    await user.click(within(dialog).getByRole("button", { name: "Ajouter" }));
    expect(
      await within(dialog).findByText("La fin doit être après le début."),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Annuler" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(
      mockedFetch.mock.calls.filter(([, init]) => init?.method === "POST"),
    ).toHaveLength(0);
  });

  it("lets a manager edit and delete a slot", async () => {
    signIn("manager");
    const writes: string[] = [];
    backend({
      slots: [slot],
      people: [{ ...ana, role: "employee", is_active: true }],
      write: (path, init) => {
        writes.push(`${init?.method} ${path}`);
        return new Response(null, {
          status: init?.method === "DELETE" ? 204 : 200,
        });
      },
    });
    const user = userEvent.setup();
    render(<PlanningPage />);

    await user.click(await screen.findByRole("link", { name: "Mon équipe" }));
    const grid = await screen.findByRole("table");
    await user.click(
      within(grid).getByRole("button", {
        name: "Ana Bello, lundi 19 octobre, Bureau, de 09:00 à 17:00",
      }),
    );
    let dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Début")).toHaveValue("09:00");
    await user.click(
      within(dialog).getByRole("button", { name: "Enregistrer" }),
    );
    await waitFor(() => expect(writes).toEqual(["PATCH /v1/schedules/s1/"]));

    await user.click(
      within(screen.getByRole("table")).getByRole("button", {
        name: /Bureau, de 09:00 à 17:00/,
      }),
    );
    dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Supprimer le créneau" }),
    );
    const confirm = await screen.findByRole("dialog", {
      name: "Supprimer ce créneau ?",
    });
    expect(confirm).toHaveTextContent("lundi 19 octobre de Ana Bello");
    await user.click(
      within(confirm).getByRole("button", { name: "Supprimer" }),
    );
    await waitFor(() => expect(writes).toContain("DELETE /v1/schedules/s1/"));
  });

  it("filters the team and says when nobody matches", async () => {
    signIn("manager");
    backend({
      people: [
        { ...ana, role: "employee", is_active: true },
        { ...leo, role: "employee", is_active: true },
        { ...leo, id: "gone", role: "employee", is_active: false },
        {
          id: "u1",
          email: "me@primebank.fr",
          first_name: "Moi",
          last_name: "M",
          role: "manager",
          is_active: true,
        },
      ],
    });
    const user = userEvent.setup();
    render(<PlanningPage />);

    await user.click(await screen.findByRole("link", { name: "Mon équipe" }));
    const grid = await screen.findByRole("table");
    // Two people, plus the "Total" row.
    expect(within(grid).getAllByRole("rowheader")).toHaveLength(3);

    await user.type(screen.getByLabelText("Rechercher une personne"), "léo");
    expect(
      within(screen.getByRole("table")).getAllByRole("rowheader"),
    ).toHaveLength(2);

    await user.type(screen.getByLabelText("Rechercher une personne"), "zz");
    expect(await screen.findByText("Aucun résultat")).toBeInTheDocument();
  });

  it("filters slots by type and totals each day", async () => {
    signIn("manager");
    backend({
      slots: [
        slot,
        { ...slot, id: "s2", date: "2026-10-20", work_mode: "remote" },
      ],
      people: [{ ...ana, role: "employee", is_active: true }],
    });
    const user = userEvent.setup();
    render(<PlanningPage />);
    await user.click(await screen.findByRole("link", { name: "Mon équipe" }));
    const grid = await screen.findByRole("table");
    expect(within(grid).getByText("Télétravail")).toBeInTheDocument();
    expect(within(grid).getAllByText("1 personne")).toHaveLength(2);

    const remote = screen.getByRole("button", { name: /Télétravail\s*1/ });
    expect(remote).toHaveAttribute("aria-pressed", "true");
    await user.click(remote);
    expect(remote).toHaveAttribute("aria-pressed", "false");
    expect(within(grid).queryByText("Télétravail")).not.toBeInTheDocument();
    expect(within(grid).getByText("Bureau")).toBeInTheDocument();

    await user.click(remote);
    expect(within(grid).getByText("Télétravail")).toBeInTheDocument();
  });

  it("tells a manager without a team that nobody is there yet", async () => {
    signIn("manager");
    backend({});
    const user = userEvent.setup();
    render(<PlanningPage />);
    await user.click(await screen.findByRole("link", { name: "Mon équipe" }));
    expect(await screen.findByText("Personne à planifier")).toBeInTheDocument();
  });

  it("hides a team member's sick leave reason from the manager", async () => {
    signIn("manager");
    backend({
      slots: [{ ...slot, type: "sick" }],
      people: [{ ...ana, role: "employee", is_active: true }],
    });
    const user = userEvent.setup();
    render(<PlanningPage />);
    await user.click(await screen.findByRole("link", { name: "Mon équipe" }));
    const grid = await screen.findByRole("table");
    expect(within(grid).getByText("Absence")).toBeInTheDocument();
    expect(within(grid).queryByText("Arrêt maladie")).not.toBeInTheDocument();
  });

  it("shows the day picker for phones and lets an admin plan himself", async () => {
    signIn("admin");
    backend({ people: [{ ...ana, role: "employee", is_active: true }] });
    const user = userEvent.setup();
    render(<PlanningPage />);

    await user.click(
      await screen.findByRole("button", {
        name: "Ajouter un créneau le lundi 19 octobre",
      }),
    );
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Annuler" }));

    await user.click(screen.getByRole("link", { name: "Collaborateurs" }));
    const picker = await screen.findByRole("group", {
      name: "Choisir le jour",
    });
    const tuesday = within(picker).getByRole("button", {
      name: "mardi 20 octobre",
    });
    expect(tuesday).toHaveAttribute("aria-pressed", "true");
    const friday = within(picker).getByRole("button", {
      name: "vendredi 23 octobre",
    });
    await user.click(friday);
    expect(friday).toHaveAttribute("aria-pressed", "true");
  });
  it("opens the slot details in a side panel on wide screens", async () => {
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({
          matches: true,
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
    signIn("manager");
    backend({
      slots: [slot],
      people: [{ ...ana, role: "employee", is_active: true }],
    });
    const user = userEvent.setup();
    render(<PlanningPage />);

    await user.click(await screen.findByRole("link", { name: "Mon équipe" }));
    const chip = within(await screen.findByRole("table")).getByRole("button", {
      name: "Ana Bello, lundi 19 octobre, Bureau, de 09:00 à 17:00",
    });
    await user.click(chip);
    const panel = screen.getByRole("complementary", {
      name: "Détail du créneau",
    });
    expect(chip).toHaveAttribute("aria-pressed", "true");
    expect(within(panel).getByText("8 h")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(within(panel).getByRole("button", { name: "Modifier" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Annuler" }));

    await user.click(
      within(panel).getByRole("button", { name: "Fermer le détail" }),
    );
    expect(
      screen.queryByRole("complementary", { name: "Détail du créneau" }),
    ).not.toBeInTheDocument();
    vi.mocked(window.matchMedia).mockRestore();
  });

  it("asks who to plan when a new slot is started from the header", async () => {
    signIn("manager");
    backend({ people: [{ ...ana, role: "employee", is_active: true }] });
    const user = userEvent.setup();
    render(<PlanningPage />);

    await user.click(await screen.findByRole("link", { name: "Mon équipe" }));
    await screen.findByRole("table");
    await user.click(screen.getByRole("button", { name: "Nouveau créneau" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Personne")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Ajouter" }));
    expect(
      await within(dialog).findByText("Choisissez la personne à planifier."),
    ).toBeInTheDocument();
    expect(
      mockedFetch.mock.calls.filter(([, init]) => init?.method === "POST"),
    ).toHaveLength(0);
  });

  it("shows one day at a time in day mode", async () => {
    signIn("manager");
    backend({
      slots: [slot],
      people: [
        { ...ana, role: "employee", is_active: true },
        { ...leo, role: "employee", is_active: true },
      ],
    });
    const user = userEvent.setup();
    render(<PlanningPage />);

    await user.click(await screen.findByRole("link", { name: "Mon équipe" }));
    await screen.findByRole("table");
    await user.click(screen.getByRole("button", { name: "Jour" }));
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    const picker = screen.getByRole("group", { name: "Choisir le jour" });
    await user.click(
      within(picker).getByRole("button", { name: "lundi 19 octobre" }),
    );
    expect(screen.getByText("1 en poste")).toBeInTheDocument();
    expect(screen.getByText("Sans créneau")).toBeInTheDocument();
  });

  describe("remote work asked by the viewer", () => {
    const later = (fields: Partial<Schedule>): Schedule => ({
      ...slot,
      date: "2026-10-22",
      user: ana,
      ...fields,
    });

    it("asks for a remote day on a free day from today on", async () => {
      signIn("employee", "u2");
      backend({ absences: [absence] });
      const user = userEvent.setup();
      render(<PlanningPage />);

      await screen.findAllByText("Rien de prévu");
      // Monday is over and Wednesday is a day off: nothing to ask there.
      expect(
        screen.queryByRole("button", {
          name: "Demander le télétravail le lundi 19 octobre",
        }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", {
          name: "Demander le télétravail le mercredi 21 octobre",
        }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", {
          name: "Demander le télétravail le samedi 24 octobre",
        }),
      ).not.toBeInTheDocument();

      await user.click(
        screen.getByRole("button", {
          name: "Demander le télétravail le jeudi 22 octobre",
        }),
      );
      const dialog = await screen.findByRole("dialog", {
        name: "Demander le télétravail",
      });
      expect(within(dialog).queryByText("Type")).not.toBeInTheDocument();

      await user.click(within(dialog).getByRole("button", { name: /^Date/ }));
      const day = (name: RegExp) => screen.getByRole("button", { name });
      expect(day(/lundi 19 octobre 2026/)).toBeDisabled();
      expect(day(/samedi 24 octobre 2026/)).toBeDisabled();
      expect(day(/vendredi 23 octobre 2026/)).toBeEnabled();
      await user.keyboard("{Escape}");

      await user.click(
        within(dialog).getByRole("button", { name: "Envoyer la demande" }),
      );

      await waitFor(() =>
        expect(mockedFetch).toHaveBeenCalledWith("/v1/schedules/", {
          method: "POST",
          body: JSON.stringify({
            date: "2026-10-22",
            planned_start: "09:00",
            planned_end: "17:00",
            type: "work",
            work_mode: "remote",
            user_id: "u2",
          }),
        }),
      );
    });

    it("turns a day at the office into a request", async () => {
      signIn("employee", "u2");
      backend({ slots: [later({})] });
      const user = userEvent.setup();
      render(<PlanningPage />);

      await user.click(
        await screen.findByRole("button", {
          name: "Bureau, de 09:00 à 17:00",
        }),
      );
      const dialog = await screen.findByRole("dialog", {
        name: "Demander le télétravail ?",
      });
      expect(dialog).toHaveTextContent("jeudi 22 octobre (09:00-17:00)");
      await user.click(
        within(dialog).getByRole("button", { name: "Envoyer la demande" }),
      );

      await waitFor(() =>
        expect(mockedFetch).toHaveBeenCalledWith(
          "/v1/schedules/s1/remote-request/",
          { method: "POST", body: undefined },
        ),
      );
    });

    it("withdraws a pending request", async () => {
      signIn("employee", "u2");
      backend({
        slots: [later({ work_mode: "remote", remote_status: "pending" })],
      });
      const user = userEvent.setup();
      render(<PlanningPage />);

      await user.click(
        await screen.findByRole("button", {
          name: "Télétravail (en attente), de 09:00 à 17:00",
        }),
      );
      const dialog = await screen.findByRole("dialog", {
        name: "Retirer cette demande ?",
      });
      await user.click(
        within(dialog).getByRole("button", { name: "Retirer la demande" }),
      );

      await waitFor(() =>
        expect(mockedFetch).toHaveBeenCalledWith(
          "/v1/schedules/s1/remote-request/",
          { method: "DELETE", body: undefined },
        ),
      );
    });

    it("keeps the page when the request is refused", async () => {
      signIn("manager");
      backend({
        slots: [later({ user: { ...ana, id: "u1" } })],
        write: () =>
          new Response(
            JSON.stringify({ error: { message: "Limite atteinte." } }),
            { status: 400 },
          ),
      });
      const user = userEvent.setup();
      render(<PlanningPage />);

      await user.click(
        await screen.findByRole("button", {
          name: "Bureau, de 09:00 à 17:00",
        }),
      );
      const dialog = await screen.findByRole("dialog", {
        name: "Demander le télétravail ?",
      });
      await user.click(
        within(dialog).getByRole("button", { name: "Envoyer la demande" }),
      );
      await waitFor(() =>
        expect(
          screen.queryByRole("dialog", { name: "Demander le télétravail ?" }),
        ).not.toBeInTheDocument(),
      );
    });

    it("offers the request in the side panel on wide screens", async () => {
      vi.spyOn(window, "matchMedia").mockImplementation(
        (query: string) =>
          ({
            matches: true,
            media: query,
            addEventListener: () => {},
            removeEventListener: () => {},
          }) as unknown as MediaQueryList,
      );
      signIn("employee", "u2");
      backend({ slots: [later({}), later({ id: "s2", date: "2026-10-19" })] });
      const user = userEvent.setup();
      render(<PlanningPage />);

      // A day already over offers nothing.
      const [past, coming] = await screen.findAllByRole("button", {
        name: "Bureau, de 09:00 à 17:00",
      });
      await user.click(past);
      let panel = screen.getByRole("complementary", {
        name: "Détail du créneau",
      });
      expect(
        within(panel).queryByRole("button", { name: /télétravail/ }),
      ).toBeNull();

      await user.click(coming);
      panel = screen.getByRole("complementary", { name: "Détail du créneau" });
      await user.click(
        within(panel).getByRole("button", { name: "Demander le télétravail" }),
      );
      expect(
        await screen.findByRole("dialog", {
          name: "Demander le télétravail ?",
        }),
      ).toBeInTheDocument();
      vi.mocked(window.matchMedia).mockRestore();
    });
  });
});
