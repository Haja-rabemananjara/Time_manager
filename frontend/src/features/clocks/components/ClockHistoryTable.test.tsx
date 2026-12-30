import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ClockHistoryTable } from "./ClockHistoryTable";

describe("ClockHistoryTable", () => {
  it("says when the period has no clock", () => {
    render(<ClockHistoryTable rows={[]} />);
    expect(
      screen.getByText("Aucun pointage sur cette période."),
    ).toBeInTheDocument();
  });
});

describe("ClockHistoryTable, a clock without departure", () => {
  const row = {
    id: "c1",
    day: "mar. 15 déc.",
    arrival: "08:02",
    departure: "--:--",
    minutes: null,
    mode: "Bureau",
    status: "À régulariser",
    clockIn: "2026-12-15T07:02:00.000Z",
    clockOut: null,
    fixable: true,
    correctable: false,
    kiosk: false,
  };

  it("offers to declare the departure", async () => {
    const onCorrect = vi.fn();
    render(<ClockHistoryTable rows={[row]} onCorrect={onCorrect} />);
    await userEvent.click(
      screen.getByRole("button", {
        name: "Déclarer mon départ du mar. 15 déc.",
      }),
    );
    expect(onCorrect).toHaveBeenCalledWith(row);
  });

  it("says a request is already waiting", () => {
    render(
      <ClockHistoryTable
        rows={[row]}
        pending={new Set(["c1"])}
        onCorrect={vi.fn()}
      />,
    );
    expect(screen.getByText("Demande envoyée")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows the empty departure when nothing can be declared", () => {
    render(<ClockHistoryTable rows={[row]} />);
    expect(screen.getByText("--:--")).toBeInTheDocument();
  });

  it("offers to correct a finished clock, once", async () => {
    const onCorrect = vi.fn();
    const finished = { ...row, fixable: false, correctable: true };
    const { rerender } = render(
      <ClockHistoryTable rows={[finished]} onCorrect={onCorrect} />,
    );
    await userEvent.click(
      screen.getByRole("button", {
        name: "Corriger le pointage du mar. 15 déc., 08:02",
      }),
    );
    expect(onCorrect).toHaveBeenCalledWith(finished);

    rerender(
      <ClockHistoryTable
        rows={[finished]}
        pending={new Set(["c1"])}
        onCorrect={onCorrect}
      />,
    );
    expect(screen.getByText("Demande envoyée")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("ClockHistoryTable, a clock scanned at a kiosk", () => {
  const row = {
    id: "c2",
    day: "mer. 16 déc.",
    arrival: "08:58",
    departure: "17:31",
    minutes: 513,
    mode: "Bureau",
    status: "Terminé",
    clockIn: "2026-12-16T07:58:00.000Z",
    clockOut: "2026-12-16T16:31:00.000Z",
    fixable: false,
    correctable: true,
  };

  it("marks the kiosk in words, not by the icon alone", () => {
    render(<ClockHistoryTable rows={[{ ...row, kiosk: true }]} />);
    expect(screen.getByText(", pointé à une borne")).toBeInTheDocument();
  });

  it("adds nothing to a clock made with the button", () => {
    render(<ClockHistoryTable rows={[{ ...row, kiosk: false }]} />);
    expect(screen.queryByText(/borne/)).not.toBeInTheDocument();
  });
});
