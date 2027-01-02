import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { toast } from "sonner";

import { LEAVE } from "@/test/fixtures/leaves";

import {
  backend,
  lucas,
  mockedFetch,
  page,
  renderPage,
  setupManagerSession,
} from "@/test/fixtures/manager";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe("ManagerPage", () => {
  setupManagerSession();

  it("shows today, the pending requests and last week's figures", async () => {
    backend();
    renderPage();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Mon équipe" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("Sur site · 09:00 - 17:00"),
    ).toBeInTheDocument();
    expect(screen.getByText("Rien de prévu")).toBeInTheDocument();
    expect(
      screen.getByText(/vendredi 23 octobre : journée à distance/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Accepter le télétravail de Inès Benali",
      }),
    ).toBeEnabled();

    expect(
      await screen.findByRole("heading", { name: "Taux de ponctualité" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("Aucun pointage")).toBeInTheDocument();
    expect(
      screen.getByText("Heures supplémentaires élevées"),
    ).toBeInTheDocument();
    expect(mockedFetch).toHaveBeenCalledWith(
      "/v1/reports/team/t1/?from=2026-10-12&to=2026-10-18",
    );
    expect(mockedFetch).not.toHaveBeenCalledWith(
      expect.stringContaining("/v1/contracts/"),
    );
  });

  it("counts the leave requests with the remote days to answer", async () => {
    backend({ leaves: [LEAVE, { ...LEAVE, id: "l2" }] });
    renderPage();
    expect(
      await screen.findByText("1 télétravail, 2 congés"),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: /^Accepter le congé/ }),
    ).toHaveLength(2);
  });

  it("counts the clock corrections to decide too", async () => {
    const correction = {
      id: "r1",
      requester: lucas,
      original_clock: "c1",
      original_clock_in: "2026-10-20T07:00:00Z",
      original_clock_out: null,
      proposed_clock_in: "2026-10-20T07:00:00Z",
      proposed_clock_out: "2026-10-20T16:00:00Z",
      reason: "Oubli en partant",
      status: "pending",
    };
    backend({ corrections: [correction] });
    const { unmount } = renderPage();
    expect(
      await screen.findByText("1 télétravail, 1 correction"),
    ).toBeInTheDocument();
    unmount();

    backend({ corrections: [correction, { ...correction, id: "r2" }] });
    renderPage();
    expect(
      await screen.findByText("1 télétravail, 2 corrections"),
    ).toBeInTheDocument();
  });

  it("keeps the large panels closed until they are opened", async () => {
    backend();
    renderPage();

    const title = await screen.findByRole("heading", { name: "Aujourd'hui" });
    const panel = title.closest("details");
    expect(panel).not.toHaveAttribute("open");

    await userEvent.click(title);
    expect(panel).toHaveAttribute("open");
  });

  it("reloads every figure when the period changes", async () => {
    backend();
    renderPage();
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: /^Période/ }));
    await user.click(await screen.findByRole("button", { name: "Ce mois" }));

    await waitFor(() =>
      expect(mockedFetch).toHaveBeenCalledWith(
        "/v1/reports/team/t1/?from=2026-10-01&to=2026-10-22",
      ),
    );
    expect(mockedFetch).toHaveBeenCalledWith(
      "/v1/reports/global/?from=2026-10-01&to=2026-10-22&target=team%3At1",
    );
  });

  it("tells a manager without team to ask an administrator", async () => {
    backend({ teams: page([]) });
    renderPage();
    expect(
      await screen.findByText("Vous ne gérez encore aucune équipe"),
    ).toBeInTheDocument();
    expect(screen.getByText(/un administrateur doit/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Créer une équipe" }),
    ).not.toBeInTheDocument();
  });

  it("offers a retry when the teams cannot be loaded", async () => {
    backend({ teamsStatus: 500 });
    renderPage();
    expect(
      await screen.findByText("Vos équipes n'ont pas pu être chargées."),
    ).toBeInTheDocument();
    backend();
    await userEvent.click(screen.getByRole("button", { name: /Réessayer/ }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Mon équipe" }),
    ).toBeInTheDocument();
  });
  it("switches to the management of the manager's teams", async () => {
    backend();
    renderPage();
    const user = userEvent.setup();

    await user.click(screen.getByRole("link", { name: "Gestion de l'équipe" }));

    expect(
      await screen.findByRole("button", { name: /Support/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Gestion de l'équipe", { selector: "p" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Gestion de l'équipe" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("opens on the management view from its address", async () => {
    backend();
    renderPage("/manager?vue=gestion");

    expect(
      await screen.findByRole("searchbox", { name: /Rechercher une équipe/ }),
    ).toBeInTheDocument();
  });

  it("approves a remote-work request from all pending ones", async () => {
    backend();
    renderPage();
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole("button", {
        name: "Accepter le télétravail de Inès Benali",
      }),
    );

    await waitFor(() =>
      expect(mockedFetch).toHaveBeenCalledWith(
        "/v1/schedules/u3-2026-10-23/remote/",
        { method: "PATCH", body: JSON.stringify({ status: "approved" }) },
      ),
    );
    expect(toast.success).toHaveBeenCalledWith(
      "Télétravail accepté pour Inès Benali",
    );
    // The window starts today: no more reading every pending request ever.
    expect(mockedFetch).toHaveBeenCalledWith(
      expect.stringContaining("remote_status=pending&date_from=2026-10-22"),
    );
  });

  it("rejects a remote-work request", async () => {
    backend();
    renderPage();
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole("button", {
        name: "Refuser le télétravail de Inès Benali",
      }),
    );
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Refuser",
      }),
    );

    await waitFor(() =>
      expect(mockedFetch).toHaveBeenCalledWith(
        "/v1/schedules/u3-2026-10-23/remote/",
        { method: "PATCH", body: JSON.stringify({ status: "rejected" }) },
      ),
    );
  });

  it("shows the API message when the request was already answered", async () => {
    backend({
      decision: {
        status: 400,
        body: { error: { code: "invalid", message: "Demande déjà traitée." } },
      },
    });
    renderPage();
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole("button", {
        name: "Accepter le télétravail de Inès Benali",
      }),
    );

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Demande déjà traitée."),
    );
  });

  it("says so on a weekend instead of listing everybody as free", async () => {
    vi.setSystemTime(new Date(2026, 9, 24, 10, 0)); // samedi 24 octobre 2026
    backend();
    renderPage();

    expect(
      await screen.findByText("Pas de journée travaillée aujourd'hui."),
    ).toBeInTheDocument();
    expect(screen.getByText("Week-end")).toBeInTheDocument();
    expect(screen.queryByText("Rien de prévu")).toBeNull();
  });
});
