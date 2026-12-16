import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Schedule } from "@/features/planning/types";

import { PendingRequests } from "./PendingRequests";

const mutateAsync = vi.fn();
vi.mock("../hooks", () => ({
  useDecideRemote: () => ({ mutateAsync }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const lucas = {
  id: "u1",
  email: "l@pb.fr",
  first_name: "Lucas",
  last_name: "Girard",
};

const slot = (id: string, date: string, start: string, end: string): Schedule =>
  ({
    id,
    user: lucas,
    date,
    planned_start: start,
    planned_end: end,
    type: "work",
    work_mode: "remote",
    remote_status: "pending",
    created_by: "m1",
    created_at: "",
    updated_at: "",
  }) as Schedule;

describe("PendingRequests", () => {
  beforeEach(() => {
    mutateAsync.mockReset();
    mutateAsync.mockResolvedValue(undefined);
  });

  it("says so when nothing is waiting", () => {
    render(<PendingRequests requests={[]} />);
    expect(screen.getByText("Aucune demande en attente.")).toBeInTheDocument();
  });

  it("merges the slots of a day into one line", () => {
    render(
      <PendingRequests
        requests={[
          slot("s1", "2026-10-21", "09:00:00", "12:30:00"),
          slot("s2", "2026-10-21", "13:30:00", "17:00:00"),
        ]}
      />,
    );

    expect(
      screen.getByText(
        /mercredi 21 octobre : journée à distance, 09:00 - 17:00/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Accepter le télétravail de Lucas Girard",
      }),
    ).toBeInTheDocument();
  });

  it("answers every day of a person in one click", async () => {
    render(
      <PendingRequests
        requests={[
          slot("s1", "2026-10-21", "09:00:00", "17:00:00"),
          slot("s2", "2026-10-22", "09:00:00", "17:00:00"),
          slot("s3", "2026-10-23", "09:00:00", "17:00:00"),
        ]}
      />,
    );

    expect(screen.getByText("3 jours")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", {
        name: "Accepter les 3 jours de Lucas Girard",
      }),
    );
    expect(mutateAsync).toHaveBeenCalledTimes(3);
    expect(mutateAsync.mock.calls.map(([args]) => args.id)).toEqual([
      "s1",
      "s2",
      "s3",
    ]);
  });

  it("answers a single day without touching the others", async () => {
    render(
      <PendingRequests
        requests={[
          slot("s1", "2026-10-21", "09:00:00", "17:00:00"),
          slot("s2", "2026-10-22", "09:00:00", "17:00:00"),
        ]}
      />,
    );

    await userEvent.click(
      screen.getByRole("button", {
        name: "Refuser le télétravail de Lucas Girard, jeudi 22 octobre",
      }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Refuser le télétravail de Lucas Girard ?",
    });
    expect(dialog).toHaveTextContent("refusé pour le jeudi 22 octobre");
    expect(mutateAsync).not.toHaveBeenCalled();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Refuser" }),
    );
    expect(mutateAsync).toHaveBeenCalledTimes(1);
    expect(mutateAsync.mock.calls[0][0]).toEqual({
      id: "s2",
      status: "rejected",
    });
  });

  it("asks before refusing every day, and Annuler keeps them waiting", async () => {
    render(
      <PendingRequests
        requests={[
          slot("s1", "2026-10-21", "09:00:00", "17:00:00"),
          slot("s2", "2026-10-22", "09:00:00", "17:00:00"),
        ]}
      />,
    );

    await userEvent.click(
      screen.getByRole("button", {
        name: "Refuser les 2 jours de Lucas Girard",
      }),
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("les 2 jours demandés");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Annuler" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(mutateAsync).not.toHaveBeenCalled();

    await userEvent.click(
      screen.getByRole("button", {
        name: "Refuser les 2 jours de Lucas Girard",
      }),
    );
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Refuser",
      }),
    );
    expect(mutateAsync).toHaveBeenCalledTimes(2);
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });
});
