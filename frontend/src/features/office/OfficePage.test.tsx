import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Role } from "@/features/auth/jwt";
import type { LeaveRequest } from "@/features/leaves/types";
import type { Schedule } from "@/features/planning/types";
import type { Pole, User } from "@/features/users/types";
import { addDays, today } from "@/lib/day";
import { apiFetch } from "@/lib/api-client";
import { checkA11y } from "@/test/axe";
import { fakeToken } from "@/test/fake-token";
import { LEAVE } from "@/test/fixtures/leaves";
import { DESKS_PER_FLOOR } from "./office-model";
import { DEPARTMENTS } from "./office-scene/layout";
import type { PresenceEntry, PresenceStatus } from "./presence/types";

// jsdom has no WebGL context, so the renderer is replaced by a stub.
vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();

  class FakeWebGLRenderer {
    domElement = document.createElement("canvas");
    shadowMap = { enabled: false, type: 0 };
    setPixelRatio = vi.fn();
    setSize = vi.fn();
    render = vi.fn();
    dispose = vi.fn();
  }

  return { ...actual, WebGLRenderer: FakeWebGLRenderer };
});

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));

import { OfficePage } from "./OfficePage";

type Account = {
  id: string;
  name: string;
  role: Role;
  pole: Pole | "";
  status: PresenceStatus;
};

const account = (
  id: string,
  name: string,
  status: PresenceStatus,
  pole: Pole | "" = "it",
  role: Role = "employee",
): Account => ({ id, name, status, pole, role });

const STAFF: Account[] = [
  account("ada", "Ada", "office", "it", "manager"),
  account("bob", "Bob", "office"),
  account("cy", "Cy", "remote"),
  account("dan", "Dan", "leave", "finance"),
  account("eve", "Eve", "absent", "finance"),
  account("flo", "Flo", "office", "hr"),
  account("root", "Root", "office", "", "admin"),
];

const userOf = ({ id, name, role, pole }: Account): User => ({
  id,
  email: `${id}@example.test`,
  first_name: name,
  last_name: "Test",
  phone: "",
  role,
  pole,
  is_active: true,
  avatar: null,
  date_joined: "",
});

const entryOf = ({ id, name, role, pole, status }: Account): PresenceEntry => ({
  id,
  first_name: name,
  last_name: "Test",
  role,
  pole,
  status,
  work_mode: null,
  arrival: null,
  departure: null,
  teams: [],
  managers: [],
});

const requestOf = (owner: string): Schedule => ({
  id: `request-${owner}`,
  user: { id: owner, email: "", first_name: owner, last_name: "Test" },
  date: addDays(today(), 3),
  planned_start: "09:00:00",
  planned_end: "17:00:00",
  type: "work",
  work_mode: "remote",
  remote_status: "pending",
  created_by: owner,
  created_at: "",
  updated_at: "",
});

const leaveOf = (owner: string): LeaveRequest => ({
  ...LEAVE,
  requester: { ...LEAVE.requester, id: owner, first_name: owner },
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
const page = <T,>(results: T[]) =>
  json({ count: results.length, next: null, previous: null, results });

type Backend = {
  staff?: Account[];
  requests?: Schedule[];
  leaves?: LeaveRequest[];
  usersStatus?: number;
  presenceStatus?: number;
  requestsStatus?: number;
  leavesStatus?: number;
};

function backend({
  staff = STAFF,
  requests = [requestOf("cy")],
  leaves = [],
  usersStatus = 200,
  presenceStatus = 200,
  requestsStatus = 200,
  leavesStatus = 200,
}: Backend = {}) {
  vi.mocked(apiFetch).mockImplementation(async (input, init) => {
    const url = String(input);
    if (init?.method) return json({});
    if (url.startsWith("/v1/users/"))
      return usersStatus === 200
        ? page(staff.map(userOf))
        : json({}, usersStatus);
    if (url.startsWith("/v1/presence/today"))
      return json(
        { date: today(), results: staff.map(entryOf) },
        presenceStatus,
      );
    if (url.startsWith("/v1/schedules/"))
      return requestsStatus === 200 ? page(requests) : json({}, requestsStatus);
    if (url.startsWith("/v1/leave-requests/"))
      return leavesStatus === 200 ? page(leaves) : json({}, leavesStatus);
    return page([]);
  });
}

function signIn(role: Role, userId: string) {
  sessionStorage.setItem(
    "tm.access",
    fakeToken(role, "moi@example.test", { user_id: userId }),
  );
}

async function openPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <OfficePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await waitFor(() =>
    expect(screen.queryByText("Chargement du plan…")).toBeNull(),
  );
  return view;
}

const group = (name: string) => within(screen.getByRole("group", { name }));
const statusButton = (name: RegExp) =>
  group("Filtrer par statut").getByRole("button", { name });
const roleButton = (name: RegExp) =>
  group("Filtrer par rôle").getByRole("button", { name });
const teamButton = (name: RegExp) =>
  within(
    screen.getByRole("navigation", { name: "Bâtiment et équipe" }),
  ).getByRole("button", { name });

beforeEach(() => {
  sessionStorage.clear();
  signIn("admin", "root");
  backend();
});

describe("OfficePage, scene", () => {
  it("renders the 3D scene inside an aria-hidden wrapper", async () => {
    const { container } = await openPage();
    expect(
      container.querySelector('[aria-hidden="true"] canvas'),
    ).not.toBeNull();
  });

  it("has no accessibility violation", async () => {
    const { container } = await openPage();
    expect(await checkA11y(container)).toHaveNoViolations();
  });
});

describe("OfficePage, filters", () => {
  it("shows one button per status and per role, with its head count", async () => {
    await openPage();

    await waitFor(() =>
      expect(statusButton(/Demandes en attente\s*1/)).toBeInTheDocument(),
    );
    expect(statusButton(/Présents\s*4/)).toBeInTheDocument();
    expect(statusButton(/Télétravail\s*1/)).toBeInTheDocument();
    expect(statusButton(/Pas au travail\s*2/)).toBeInTheDocument();
    expect(roleButton(/Managers\s*1/)).toBeInTheDocument();
    expect(roleButton(/Administrateurs\s*1/)).toBeInTheDocument();
    expect(roleButton(/Ressources humaines\s*1/)).toBeInTheDocument();
    expect(roleButton(/Employés\s*4/)).toBeInTheDocument();
  });

  it("highlights on the first click and shows everyone again on the second", async () => {
    const user = userEvent.setup();
    await openPage();
    expect(screen.getByText("7 personnes")).toBeInTheDocument();

    await user.click(statusButton(/Présents/));
    expect(statusButton(/Présents/)).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("4 personnes sur 7")).toBeInTheDocument();

    await user.click(statusButton(/Présents/));
    expect(statusButton(/Présents/)).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("7 personnes")).toBeInTheDocument();
  });

  it("works with the keyboard alone", async () => {
    const user = userEvent.setup();
    await openPage();

    statusButton(/Pas au travail/).focus();
    await user.keyboard("{Enter}");
    expect(statusButton(/Pas au travail/)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await user.keyboard(" ");
    expect(statusButton(/Pas au travail/)).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("filters the counters as well: a role narrows the status counts", async () => {
    const user = userEvent.setup();
    await openPage();

    await user.click(roleButton(/Employés/));

    expect(statusButton(/Présents\s*1/)).toBeInTheDocument();
    expect(statusButton(/Pas au travail\s*2/)).toBeInTheDocument();
  });

  it("clears every filter at once", async () => {
    const user = userEvent.setup();
    await openPage();
    expect(
      screen.queryByRole("button", { name: "Effacer les filtres" }),
    ).toBeNull();

    await user.click(statusButton(/Pas au travail/));
    await user.click(roleButton(/Employés/));
    await user.click(
      screen.getByRole("button", { name: "Effacer les filtres" }),
    );

    expect(statusButton(/Pas au travail/)).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(roleButton(/Employés/)).toHaveAttribute("aria-pressed", "false");
  });

  it("says when nobody matches", async () => {
    const user = userEvent.setup();
    await openPage();

    await user.click(statusButton(/Télétravail/));
    await user.click(roleButton(/Administrateurs/));

    expect(
      screen.getByText("Personne ne correspond à ces filtres."),
    ).toBeInTheDocument();
  });
});

describe("OfficePage, building and team", () => {
  it("narrows the counters to a team, then returns to the overview", async () => {
    const user = userEvent.setup();
    await openPage();

    await user.click(teamButton(/^Finance/));
    expect(teamButton(/^Finance/)).toHaveAttribute("aria-pressed", "true");
    expect(statusButton(/Pas au travail\s*2/)).toBeInTheDocument();
    expect(statusButton(/Présents\s*0/)).toBeInTheDocument();

    await user.click(teamButton(/Vue d'ensemble/));
    expect(teamButton(/^Finance/)).toHaveAttribute("aria-pressed", "false");
    expect(statusButton(/Présents\s*4/)).toBeInTheDocument();
  });

  it("gives the occupied desks of each team", async () => {
    await openPage();
    expect(teamButton(/^IT.*2 au bureau sur 3 personnes/)).toBeInTheDocument();
    expect(teamButton(/^Service client.*Équipe vide/)).toBeInTheDocument();
  });

  it("describes the building chosen with its button", async () => {
    const user = userEvent.setup();
    await openPage();

    await user.click(teamButton(/Siège social/));

    expect(teamButton(/Siège social/)).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("heading", { name: "Siège social" }),
    ).toBeInTheDocument();
  });
});

describe("OfficePage, rights on requests", () => {
  const openSheet = async (name: RegExp) => {
    const user = userEvent.setup();
    await openPage();
    await waitFor(() =>
      expect(statusButton(/Demandes en attente\s*1/)).toBeInTheDocument(),
    );
    await user.click(
      within(
        screen.getByRole("list", { name: "Employés et statuts de présence" }),
      ).getByRole("button", { name }),
    );
    return { user, sheet: within(await screen.findByRole("dialog")) };
  };
  const decisions = () =>
    vi
      .mocked(apiFetch)
      .mock.calls.filter(([, init]) => init?.method === "PATCH")
      .map(([input, init]) => [String(input), String(init?.body)]);

  it("lets an admin accept a request from the person's sheet", async () => {
    const { user, sheet } = await openSheet(/Cy Test/);

    await user.click(sheet.getByRole("button", { name: /^Accepter/ }));

    await waitFor(() => expect(decisions()).toHaveLength(1));
    expect(decisions()[0][0]).toContain("request-cy");
    expect(decisions()[0][1]).toContain("approved");
  });

  it("lets a manager refuse a member's request, after a confirmation", async () => {
    signIn("manager", "ada");
    backend({ staff: STAFF.slice(0, 3) });
    const { user, sheet } = await openSheet(/Cy Test/);

    await user.click(sheet.getByRole("button", { name: /^Refuser/ }));
    expect(decisions()).toHaveLength(0);
    await user.click(await screen.findByRole("button", { name: "Refuser" }));

    await waitFor(() => expect(decisions()).toHaveLength(1));
    expect(decisions()[0][1]).toContain("rejected");
  });

  it("shows an employee their own request without any decision button", async () => {
    signIn("employee", "cy");
    backend({ staff: [STAFF[2]] });
    const { sheet } = await openSheet(/Cy Test/);

    expect(sheet.getByText(/En attente d'une décision/)).toBeInTheDocument();
    expect(sheet.queryByRole("button", { name: /Accepter/ })).toBeNull();
    expect(sheet.queryByRole("button", { name: /Refuser/ })).toBeNull();
  });

  it("never lets a manager answer their own request", async () => {
    signIn("manager", "ada");
    backend({ staff: STAFF.slice(0, 3), requests: [requestOf("ada")] });
    const { sheet } = await openSheet(/Ada Test/);

    expect(sheet.getByText(/En attente d'une décision/)).toBeInTheDocument();
    expect(sheet.queryByRole("button", { name: /Accepter/ })).toBeNull();
  });

  it("does not present teams out of scope as empty, nor their desks as free", async () => {
    signIn("manager", "ada");
    backend({ staff: STAFF.slice(0, 3) });
    const user = userEvent.setup();
    await openPage();

    expect(teamButton(/^Finance.*Hors de votre périmètre/)).toBeInTheDocument();
    await user.click(teamButton(/Siège social/));
    const panel = within(
      screen.getByRole("complementary", { name: "Siège social" }),
    );
    expect(panel.queryByText("Places libres")).toBeNull();
    // Every floor but the one of the manager's team.
    expect(panel.getAllByText("Hors de votre périmètre.")).toHaveLength(
      DEPARTMENTS.length - 1,
    );
  });
});

describe("OfficePage, leave requests", () => {
  it("counts the people waiting for a leave too, once each", async () => {
    backend({ leaves: [leaveOf("cy"), leaveOf("dan")] });
    await openPage();

    // Cy waits for a remote day and a leave: still one person.
    await waitFor(() =>
      expect(statusButton(/Demandes en attente\s*2/)).toBeInTheDocument(),
    );
  });

  it("lets an admin accept a leave from the person's sheet", async () => {
    backend({ requests: [], leaves: [leaveOf("dan")] });
    const user = userEvent.setup();
    await openPage();
    await user.click(
      within(
        screen.getByRole("list", { name: "Employés et statuts de présence" }),
      ).getByRole("button", { name: /Dan Test/ }),
    );
    const sheet = within(await screen.findByRole("dialog"));
    await user.click(
      await sheet.findByRole("button", { name: /^Accepter le congé/ }),
    );

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/v1/leave-requests/l1/approve/",
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });

  it("says when the leaves could not be loaded", async () => {
    backend({ leavesStatus: 500 });
    await openPage();
    expect(
      await screen.findByText(/Les demandes en attente n'ont pas pu/),
    ).toBeInTheDocument();
  });
});

describe("OfficePage, empty and failed states", () => {
  it("draws no made-up people when there is no account", async () => {
    backend({ staff: [], requests: [] });
    await openPage();

    expect(
      screen.getByText("Aucune personne à afficher pour le moment."),
    ).toBeInTheDocument();
    expect(statusButton(/Présents\s*0/)).toBeInTheDocument();
    expect(screen.queryByText(/démonstration/i)).toBeNull();
  });

  it("says that the accounts could not be loaded, and draws no plan", async () => {
    backend({ usersStatus: 500 });
    const { container } = await openPage();

    expect(
      screen.getByText(/Les comptes n'ont pas pu être chargés/),
    ).toBeInTheDocument();
    expect(container.querySelector("canvas")).toBeNull();
  });

  it("does not pass off a failed request list as zero requests", async () => {
    backend({ requestsStatus: 500 });
    await openPage();

    expect(
      await screen.findByText(/Les demandes en attente n'ont pas pu/),
    ).toBeInTheDocument();
  });

  it("does not count people as present while their status is unknown", async () => {
    backend({ presenceStatus: 500 });
    await openPage();

    expect(statusButton(/Présents\s*0/)).toBeInTheDocument();
    expect(screen.getByText(/statuts sont inconnus/)).toBeInTheDocument();
  });

  it("announces the people the plan has no desk for", async () => {
    const crowd = Array.from({ length: DESKS_PER_FLOOR + 3 }, (_, n) =>
      account(`p${n}`, `P${n}`, "office"),
    );
    backend({ staff: crowd, requests: [] });
    await openPage();

    expect(
      screen.getByText(
        `Le plan montre ${DESKS_PER_FLOOR} personnes sur ${DESKS_PER_FLOOR + 3}`,
        { exact: false },
      ),
    ).toBeInTheDocument();
    // The counters agree with the presence list: nobody is left out.
    const total = DESKS_PER_FLOOR + 3;
    expect(
      statusButton(new RegExp(String.raw`Présents\s*${total}`)),
    ).toBeInTheDocument();
    expect(
      teamButton(new RegExp(`${total} au bureau sur ${total} personnes`)),
    ).toBeInTheDocument();
    await userEvent.click(teamButton(/Siège social/));
    expect(screen.getByText("+ 3 dans la liste")).toBeInTheDocument();
  });
});
