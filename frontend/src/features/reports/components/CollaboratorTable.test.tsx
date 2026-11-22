import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { CollaboratorRow } from "../breakdown";

import { CollaboratorTable } from "./CollaboratorTable";

const row = (over: Partial<CollaboratorRow> = {}): CollaboratorRow => ({
  key: "t1-u1",
  id: "u1",
  name: "Lucas Martin",
  email: "l@pb.fr",
  initials: "LM",
  teamId: "t1",
  teamName: "Support",
  worked: 40,
  due: 35,
  ratio: 40 / 35,
  overtime: 5,
  late: 2,
  absenceDays: 3,
  ...over,
});

describe("CollaboratorTable", () => {
  it("says so when nobody worked in the period", () => {
    render(<CollaboratorTable rows={[]} />);
    expect(
      screen.getByText("Aucun collaborateur sur cette période."),
    ).toBeInTheDocument();
  });

  it("shows the hours, the gap and the counts of one member", () => {
    render(<CollaboratorTable rows={[row()]} />);
    expect(screen.getByText("Lucas Martin")).toBeInTheDocument();
    expect(screen.getByText("5 h")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("3 j")).toBeInTheDocument();
    expect(screen.getByText("114 %")).toBeInTheDocument();
  });

  it("writes a measured zero with the unit of its column", () => {
    render(
      <CollaboratorTable
        rows={[row({ overtime: 0, late: 0, absenceDays: 0, ratio: 0.5 })]}
      />,
    );
    expect(screen.getByText("0 h")).toBeInTheDocument();
    expect(screen.getByText("0 j")).toBeInTheDocument();
    expect(screen.getByText("50 %")).toBeInTheDocument();
  });

  it("keeps the dash for what no contract can answer, and spells it out", () => {
    render(
      <CollaboratorTable
        rows={[row({ due: null, ratio: null, overtime: null })]}
      />,
    );
    // Once in the contract column, once read out in place of the dash.
    expect(screen.getAllByText("Sans contrat")).toHaveLength(2);
    expect(screen.getByText("–")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText("40 h")).toBeInTheDocument();
  });
});
