import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { PresenceEntry } from "./types";

const entries: PresenceEntry[] = [
  {
    id: "1",
    first_name: "Ada",
    last_name: "Lovelace",
    role: "manager",
    pole: "it",
    status: "office",
    work_mode: "office",
    arrival: "2026-12-21T08:30:00.000Z",
    departure: null,
    teams: ["Équipe IT"],
    managers: [],
  },
  {
    id: "2",
    first_name: "Grace",
    last_name: "Hopper",
    role: "employee",
    pole: "finance",
    status: "unavailable",
    work_mode: null,
    arrival: null,
    departure: null,
    teams: ["Équipe Finance"],
    managers: ["Ada Lovelace"],
  },
  {
    id: "3",
    first_name: "Alan",
    last_name: "Turing",
    role: "employee",
    pole: "it",
    status: "remote",
    work_mode: "remote",
    arrival: "2026-12-21T09:00:00.000Z",
    departure: null,
    teams: ["Équipe IT"],
    managers: ["Ada Lovelace"],
  },
];

vi.mock("./hooks", () => ({
  usePresenceToday: () => ({
    data: { date: "2026-12-21", results: entries },
    isPending: false,
    isError: false,
  }),
}));

import { OfficePresence } from "./OfficePresence";

describe("OfficePresence", () => {
  it("shows the counters and one row per visible employee", () => {
    render(<OfficePresence />);

    const list = screen.getByRole("list", {
      name: "Employés et statuts de présence",
    });
    expect(within(list).getAllByRole("button")).toHaveLength(3);
    expect(
      screen.getByRole("progressbar", { name: "Taux de présence" }),
    ).toHaveAttribute("aria-valuenow", "67");
  });

  it("never shows a reason for an unavailable employee", () => {
    render(<OfficePresence />);

    const row = screen.getByRole("button", { name: /Grace Hopper/ });
    expect(within(row).getByText("Indisponible")).toBeInTheDocument();
    expect(row.textContent).not.toMatch(/maladie|sick|famil/i);
  });

  it("narrows the list when a status filter is chosen", async () => {
    const user = userEvent.setup();
    render(<OfficePresence />);

    await user.selectOptions(screen.getByLabelText("Statut"), "remote");

    expect(
      screen.getByRole("button", { name: /Alan Turing/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Ada Lovelace/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("1 employé sur 3")).toBeInTheDocument();
  });

  it("starts again from the first page when a filter changes", async () => {
    const user = userEvent.setup();
    const crowd = Array.from({ length: 40 }, (_, index) => ({
      ...entries[2],
      id: `crowd-${index}`,
    }));
    entries.push(...crowd);
    render(<OfficePresence />);

    await user.click(screen.getByRole("button", { name: "Suivant" }));
    expect(screen.getByText("Page 2 sur 3")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Statut"), "remote");
    expect(screen.getByText("Page 1 sur 3")).toBeInTheDocument();

    entries.length = 3;
  });

  it("opens the employee sheet with the selected person's details", async () => {
    const user = userEvent.setup();
    render(<OfficePresence />);

    await user.click(screen.getByRole("button", { name: /Alan Turing/ }));

    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("heading", { name: "Alan Turing" }),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("En télétravail")).toBeInTheDocument();
    expect(within(dialog).getByText("Ada Lovelace")).toBeInTheDocument();
  });

  it("shows the arrival time only for people at the office or teleworking", async () => {
    const user = userEvent.setup();
    render(<OfficePresence />);

    await user.click(screen.getByRole("button", { name: /Grace Hopper/ }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByText("Arrivée")).not.toBeInTheDocument();
  });

  it("opens the sheet asked by the page, again for a new request on the same person", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<OfficePresence sheetRequest={{ id: "1" }} />);

    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("heading", { name: "Ada Lovelace" }),
    ).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    rerender(<OfficePresence sheetRequest={{ id: "1" }} />);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("does not report a page request back as a pick from the list", async () => {
    const onSelectEmployee = vi.fn();
    render(
      <OfficePresence
        sheetRequest={{ id: "3" }}
        onSelectEmployee={onSelectEmployee}
      />,
    );

    await screen.findByRole("dialog");
    expect(onSelectEmployee).not.toHaveBeenCalled();
  });
});
