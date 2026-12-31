import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SegmentedControl } from "./SegmentedControl";

const OPTIONS = [
  { value: "week", label: "Semaine" },
  { value: "month", label: "Mois" },
];

describe("SegmentedControl", () => {
  it("marks the selected option and reports a new choice", () => {
    const onChange = vi.fn();
    render(
      <SegmentedControl
        label="Période"
        value="month"
        options={OPTIONS}
        onChange={onChange}
      />,
    );

    expect(screen.getByRole("group", { name: "Période" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mois" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Semaine" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    fireEvent.click(screen.getByRole("button", { name: "Semaine" }));
    expect(onChange).toHaveBeenCalledWith("week");

    it("goes to the next line rather than widening the page on a phone", () => {
      render(
        <SegmentedControl
          label="Période"
          value="month"
          options={OPTIONS}
          onChange={vi.fn()}
        />,
      );
      expect(screen.getByRole("group")).toHaveClass("max-w-full", "flex-wrap");
    });
  });
});
