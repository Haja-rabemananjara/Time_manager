import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SegmentedTabs } from "./SegmentedTabs";

const OPTIONS = [
  { value: "week", label: "Semaine" },
  { value: "month", label: "Mois" },
];

describe("SegmentedTabs", () => {
  it("marks the selected option and reports a new choice", () => {
    const onChange = vi.fn();
    render(
      <SegmentedTabs
        label="Période"
        value="month"
        options={OPTIONS}
        onChange={onChange}
      />,
    );

    expect(
      screen.getByRole("tablist", { name: "Période" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Mois" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Semaine" }));
    expect(onChange).toHaveBeenCalledWith("week");
  });
});
