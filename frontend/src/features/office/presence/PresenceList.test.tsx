import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { PresenceList } from "./PresenceList";
import type { PresenceEntry } from "./types";

const people = (count: number): PresenceEntry[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `p${index + 1}`,
    first_name: "Ada",
    last_name: `N${index + 1}`,
    role: "employee",
    pole: "it",
    status: "office",
    work_mode: "office",
    arrival: null,
    departure: null,
    teams: [],
    managers: [],
  }));

const list = (entries: PresenceEntry[]) => (
  <PresenceList entries={entries} selectedId={null} onSelect={vi.fn()} />
);
const rows = () =>
  within(screen.getByRole("list"))
    .getAllByRole("button")
    .map((row) => row.textContent?.match(/N\d+/)?.[0]);
const press = (name: string) =>
  userEvent.click(screen.getByRole("button", { name }));

describe("PresenceList", () => {
  it("shows fifteen people at a time", async () => {
    render(list(people(32)));
    expect(rows()).toHaveLength(15);
    expect(screen.getByText("Page 1 sur 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Précédent" })).toBeDisabled();

    await press("Suivant");
    await press("Suivant");
    expect(rows()).toEqual(["N31", "N32"]);
    expect(screen.getByRole("button", { name: "Suivant" })).toBeDisabled();

    await press("Précédent");
    expect(rows()[0]).toBe("N16");
  });

  it("has no page buttons when everyone fits", () => {
    render(list(people(15)));
    expect(rows()).toHaveLength(15);
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("goes back to the last page when the list gets shorter", async () => {
    const { rerender } = render(list(people(31)));
    await press("Suivant");
    await press("Suivant");
    rerender(list(people(20)));
    expect(screen.getByText("Page 2 sur 2")).toBeInTheDocument();
    expect(rows()[0]).toBe("N16");
  });

  it("shows the arrival and the departure of someone who has left", () => {
    const [gone] = people(1);
    render(
      list([
        {
          ...gone,
          status: "left",
          arrival: "2026-12-21T07:30:00Z",
          departure: "2026-12-21T16:00:00Z",
        },
      ]),
    );
    expect(screen.getByText(/08:30 → 17:00/)).toBeInTheDocument();
  });
});
