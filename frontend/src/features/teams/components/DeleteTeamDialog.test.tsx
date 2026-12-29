import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";

import { deleteTeam, TeamError } from "../api";
import type { Team } from "../types";
import { DeleteTeamDialog } from "./DeleteTeamDialog";

vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  deleteTeam: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const mockedDelete = vi.mocked(deleteTeam);

const team = { id: "t1", name: "Support" } as Team;

async function confirmDeletion() {
  const onDeleted = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DeleteTeamDialog team={team} onDeleted={onDeleted} />
    </QueryClientProvider>,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Supprimer l'équipe" }),
  );
  await screen.findByText("Supprimer « Support » ?");
  await userEvent.click(screen.getByRole("button", { name: "Supprimer" }));
  return onDeleted;
}

describe("DeleteTeamDialog", () => {
  afterEach(() => vi.resetAllMocks());

  it("deletes the team once confirmed", async () => {
    mockedDelete.mockResolvedValue(undefined);
    const onDeleted = await confirmDeletion();
    await waitFor(() => expect(onDeleted).toHaveBeenCalledOnce());
    expect(mockedDelete.mock.calls[0][0]).toBe("t1");
    expect(toast.success).toHaveBeenCalledWith("Équipe supprimée");
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("shows the reason given by the API", async () => {
    mockedDelete.mockRejectedValue(new TeamError("Il reste des membres."));
    const onDeleted = await confirmDeletion();
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Il reste des membres."),
    );
    expect(onDeleted).not.toHaveBeenCalled();
    // Still open, so the admin can retry once the members are gone.
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("deletes nothing when cancelled", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <DeleteTeamDialog team={team} onDeleted={vi.fn()} />
      </QueryClientProvider>,
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Supprimer l'équipe" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(mockedDelete).not.toHaveBeenCalled();
  });

  it("falls back on a generic message", async () => {
    mockedDelete.mockRejectedValue(new Error("network"));
    await confirmDeletion();
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "La suppression a échoué. Réessayez.",
      ),
    );
  });
});
