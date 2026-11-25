import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";

import { AuditPage } from "./AuditPage";
import type { AuditEntry, AuditPage as AuditPageData } from "./types";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

const entry = (over: Partial<AuditEntry> = {}): AuditEntry => ({
  id: "11111111-aaaa-bbbb-cccc-000000000001",
  // 22:30 UTC on 15 Oct is 00:30 on 16 Oct in Paris (CEST, UTC+2).
  occurred_at: "2026-10-15T22:30:00Z",
  actor: "u-admin",
  actor_name: "Lauren Ambassa",
  action: "role_changed",
  entity_type: "User",
  entity_id: "22222222-aaaa-bbbb-cccc-000000000002",
  details: { from: "employee", to: "manager" },
  ...over,
});

const page = (
  results: AuditEntry[],
  over: Partial<AuditPageData> = {},
): AuditPageData => ({
  count: results.length,
  next: null,
  previous: null,
  results,
  ...over,
});

const marie = {
  id: "u-marie",
  email: "marie.dupont@primebank.fr",
  first_name: "Marie",
  last_name: "Dupont",
};

/** Routes each request to the audit log or to the actor search. */
function serve(audit: (query: URLSearchParams) => Response) {
  mockedFetch.mockImplementation(async (path) => {
    const [url, search = ""] = path.split("?");
    const query = new URLSearchParams(search);
    if (url === "/v1/users/") return json({ results: [marie] });
    return audit(query);
  });
}

const auditCalls = () =>
  mockedFetch.mock.calls
    .map(([path]) => path)
    .filter((path) => path.startsWith("/v1/audit"));

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <AuditPage />
    </QueryClientProvider>,
  );
}

describe("AuditPage", () => {
  beforeAll(() => {
    // cmdk scrolls the active option into view; jsdom has no layout.
    Element.prototype.scrollIntoView ??= () => {};
  });

  beforeEach(() => {
    mockedFetch.mockReset();
  });

  it("shows a named table with Paris time, actor, action and target", async () => {
    serve(() => json(page([entry()])));
    renderPage();

    const table = await screen.findByRole("table", { name: "Journal d'audit" });
    expect(within(table).getByText("16/10/2026 00:30:00")).toBeInTheDocument();
    expect(within(table).getByText("Lauren Ambassa")).toBeInTheDocument();
    expect(within(table).getByText("Rôle modifié")).toBeInTheDocument();
    expect(within(table).getByText("Utilisateur")).toBeInTheDocument();
    expect(within(table).getByText("22222222")).toBeInTheDocument();
    expect(auditCalls()).toEqual(["/v1/audit?page=1&page_size=25"]);
  });

  it("labels system lines and keeps unknown actions readable", async () => {
    serve(() =>
      json(
        page([
          entry({
            actor: null,
            actor_name: null,
            action: "brand_new_action",
            entity_type: "Gizmo",
            entity_id: null,
          }),
        ]),
      ),
    );
    renderPage();

    expect(await screen.findByText("Système")).toBeInTheDocument();
    expect(screen.getByText("brand_new_action")).toBeInTheDocument();
    expect(screen.getByText("Gizmo")).toBeInTheDocument();
  });

  it("expands a row to show the JSON payload, wired with aria", async () => {
    serve(() => json(page([entry()])));
    renderPage();

    const toggle = await screen.findByRole("button", {
      name: "Détails du 16/10/2026 00:30:00",
    });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    const panelId = toggle.getAttribute("aria-controls") as string;
    const panel = document.getElementById(panelId) as HTMLElement;
    expect(panel).toHaveAttribute("hidden");

    await userEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(panel).not.toHaveAttribute("hidden");
    expect(panel.textContent).toBe(
      JSON.stringify({ from: "employee", to: "manager" }, null, 2),
    );

    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(panel).toHaveAttribute("hidden");
  });

  it("sends the action filter with its lowercase value and goes back to page 1", async () => {
    serve(() => json(page([entry()], { count: 60, next: "next" })));
    renderPage();
    await screen.findByRole("table");

    await userEvent.click(screen.getByRole("button", { name: /Suivant/ }));
    await waitFor(() =>
      expect(auditCalls()).toContain("/v1/audit?page=2&page_size=25"),
    );

    await userEvent.selectOptions(
      screen.getByLabelText("Type d'action"),
      "role_changed",
    );
    await waitFor(() =>
      expect(auditCalls().at(-1)).toBe(
        "/v1/audit?page=1&page_size=25&action=role_changed",
      ),
    );
  });

  it("sends the period as Paris days", async () => {
    serve(() => json(page([entry()])));
    renderPage();
    await screen.findByRole("table");

    await userEvent.type(screen.getByLabelText("Du"), "2026-10-01");
    await userEvent.type(screen.getByLabelText("Au"), "2026-10-31");

    await waitFor(() =>
      expect(auditCalls().at(-1)).toBe(
        "/v1/audit?page=1&page_size=25&from=2026-10-01&to=2026-10-31",
      ),
    );
  });

  it("does not query when the end is before the start", async () => {
    serve(() => json(page([entry()])));
    renderPage();
    await screen.findByRole("table");

    await userEvent.type(screen.getByLabelText("Du"), "2026-10-20");
    await userEvent.type(screen.getByLabelText("Au"), "2026-10-10");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "La date de fin doit être",
    );
    expect(auditCalls().some((path) => path.includes("to=2026-10-10"))).toBe(
      false,
    );
  });

  it("filters by actor found through a server-side search", async () => {
    serve(() => json(page([entry()])));
    renderPage();
    await screen.findByRole("table");

    await userEvent.click(
      screen.getByRole("button", { name: /Acteur : tous/ }),
    );
    await userEvent.type(screen.getByPlaceholderText("Nom ou e-mail"), "mar");
    await waitFor(() =>
      expect(mockedFetch).toHaveBeenCalledWith(
        "/v1/users/?page_size=8&search=mar",
      ),
    );
    await userEvent.click(await screen.findByText("Marie Dupont"));

    await waitFor(() =>
      expect(auditCalls().at(-1)).toBe(
        "/v1/audit?page=1&page_size=25&actor=u-marie",
      ),
    );
    expect(
      screen.getByRole("button", { name: /Acteur : Marie Dupont/ }),
    ).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "Retirer le filtre acteur" }),
    );
    await waitFor(() =>
      expect(auditCalls().at(-1)).toBe("/v1/audit?page=1&page_size=25"),
    );
  });

  it("says so when nobody was found for the actor search", async () => {
    mockedFetch.mockImplementation(async (path) =>
      path.startsWith("/v1/users/")
        ? json({ results: [] })
        : json(page([entry()])),
    );
    renderPage();
    await screen.findByRole("table");

    await userEvent.click(
      screen.getByRole("button", { name: /Acteur : tous/ }),
    );
    expect(await screen.findByText("Aucun compte trouvé.")).toBeInTheDocument();
  });

  it("pages through the log with the server's links", async () => {
    serve((query) =>
      query.get("page") === "2"
        ? json(page([entry()], { count: 30, previous: "prev" }))
        : json(page([entry()], { count: 30, next: "next" })),
    );
    renderPage();

    expect(await screen.findByRole("status")).toHaveTextContent(
      "30 entrées · page 1 sur 2",
    );
    expect(screen.getByRole("button", { name: /Précédent/ })).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: /Suivant/ }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("page 2 sur 2"),
    );
    expect(screen.getByRole("button", { name: /Suivant/ })).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: /Précédent/ }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("page 1 sur 2"),
    );
  });

  it("uses the singular for a single entry", async () => {
    serve(() => json(page([entry()])));
    renderPage();
    expect(await screen.findByRole("status")).toHaveTextContent(
      "1 entrée · page 1 sur 1",
    );
  });

  it("shows an explicit empty state when the log is empty", async () => {
    serve(() => json(page([])));
    renderPage();
    expect(
      await screen.findByText("Le journal est vide pour l'instant"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("shows an explicit empty state when filters match nothing", async () => {
    serve((query) =>
      query.get("action") ? json(page([])) : json(page([entry()])),
    );
    renderPage();
    await screen.findByRole("table");

    await userEvent.selectOptions(
      screen.getByLabelText("Type d'action"),
      "login_failed",
    );
    expect(
      await screen.findByText("Aucune entrée ne correspond à ces filtres"),
    ).toBeInTheDocument();
  });

  it("shows a loading state, then offers to retry after an error", async () => {
    let fail = true;
    serve(() => (fail ? json({}, 500) : json(page([entry()]))));
    renderPage();

    expect(screen.getByLabelText("Chargement")).toHaveAttribute(
      "aria-busy",
      "true",
    );
    expect(
      await screen.findByText("Le journal n'a pas pu être chargé."),
    ).toBeInTheDocument();

    fail = false;
    await userEvent.click(screen.getByRole("button", { name: /Réessayer/ }));
    expect(
      await screen.findByRole("table", { name: "Journal d'audit" }),
    ).toBeInTheDocument();
  });
});
