import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ClockHistoryTable } from "./ClockHistoryTable";

describe("ClockHistoryTable", () => {
  it("says when the period has no clock", () => {
    render(<ClockHistoryTable rows={[]} />);
    expect(
      screen.getByText("Aucun pointage sur cette période."),
    ).toBeInTheDocument();
  });
});
