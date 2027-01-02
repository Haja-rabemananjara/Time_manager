import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  entry,
  json,
  mockedFetch,
  page,
  renderPage,
  serve,
} from "@/test/fixtures/audit";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));

const auditCalls = () =>
  mockedFetch.mock.calls
    .map(([path]) => path)
    .filter((path) => path.startsWith("/v1/audit"));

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
    expect(within(table).getByText("Alan Turing")).toBeInTheDocument();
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

  it("names the target instead of showing its identifier", async () => {
    serve(() => json(page([entry()])));
    renderPage();
    expect(await screen.findByText("Alan Turing")).toBeInTheDocument();
    expect(screen.queryByText("22222222")).not.toBeInTheDocument();
  });

  it("links the target to its page and only ever reads the log", async () => {
    serve(() => json(page([entry()])));
    renderPage();
    const link = await screen.findByRole("link", { name: "Alan Turing" });
    expect(link).toHaveAttribute(
      "href",
      `/utilisateurs?compte=${entry().entity_id}`,
    );

    await userEvent.click(link);

    expect(mockedFetch.mock.calls.every(([, init]) => !init?.method)).toBe(
      true,
    );
  });

  it("does not link a target that no longer exists", async () => {
    serve(() => json(page([entry({ names: {} })])));
    renderPage();
    await screen.findByText("22222222");
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("names a target that has no page without linking it", async () => {
    serve(() => json(page([entry({ entity_type: "Gizmo" })])));
    renderPage();
    expect(await screen.findByText("Alan Turing")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("keeps the short identifier of a target that has no name", async () => {
    serve(() => json(page([entry({ names: {} })])));
    renderPage();
    expect(await screen.findByText("22222222")).toBeInTheDocument();
  });

  it("explains an action in a window from the Détails button", async () => {
    serve(() => json(page([entry()])));
    renderPage();
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Détails de l'action du 16/10/2026 00:30:00",
      }),
    );

    const dialog = await screen.findByRole("dialog", { name: "Rôle modifié" });
    expect(
      within(dialog).getByText(
        "Lauren Ambassa a changé le rôle de Alan Turing : collaborateur → manager.",
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        "vendredi 16 octobre 2026 à 00:30:00 (heure de Paris)",
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("link", { name: "Alan Turing" }),
    ).toHaveAttribute("href", `/utilisateurs?compte=${entry().entity_id}`);
    expect(within(dialog).getByText("Collaborateur")).toBeInTheDocument();

    // The identifiers stay available, folded and named in plain words.
    const ids = within(dialog)
      .getByText("Identifiants techniques")
      .closest("details") as HTMLDetailsElement;
    expect(ids.open).toBe(false);
    expect(
      within(ids).getByText("N° de l'élément concerné"),
    ).toBeInTheDocument();
    expect(
      within(ids).getByText("22222222-aaaa-bbbb-cccc-000000000002"),
    ).toBeInTheDocument();
    await userEvent.click(within(ids).getByText("Identifiants techniques"));
    expect(ids.open).toBe(true);

    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("explains a system line without details or target", async () => {
    serve(() =>
      json(
        page([
          entry({
            actor: null,
            actor_name: null,
            action: "login_failed",
            entity_id: null,
            details: {},
            names: {},
          }),
        ]),
      ),
    );
    renderPage();
    await userEvent.click(
      await screen.findByRole("button", { name: /^Détails de l'action/ }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText("Système (action automatique)"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        "Aucun détail supplémentaire pour cette action.",
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("Utilisateur")).toBeInTheDocument();
    expect(within(dialog).getByText("N° de l'action")).toBeInTheDocument();
    expect(
      within(dialog).queryByText("N° de l'élément concerné"),
    ).not.toBeInTheDocument();
  });

  it("says so when an action has no details", async () => {
    serve(() => json(page([entry({ details: {} })])));
    renderPage();
    await userEvent.click(
      await screen.findByRole("button", { name: /^Détails du/ }),
    );
    expect(
      screen.getByText("Aucun détail pour cette action."),
    ).toBeInTheDocument();
  });

  it("expands a row to show readable details, wired with aria", async () => {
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
      "Ancien rôleCollaborateurNouveau rôleManager",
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
