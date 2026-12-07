import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { DateRangeFilter } from "./DateRangeFilter";

// Wednesday 14 October 2026.
const today = new Date(2026, 9, 14, 12);
const value = { from: "2026-10-05", to: "2026-10-09" };

async function openFilter() {
  const onChange = vi.fn();
  render(<DateRangeFilter value={value} today={today} onChange={onChange} />);
  await userEvent.click(screen.getByRole("button", { name: /^Période/ }));
  return onChange;
}

describe("DateRangeFilter", () => {
  it("applies a quick choice and closes", async () => {
    const onChange = await openFilter();
    await userEvent.click(
      await screen.findByRole("button", { name: "Cette semaine" }),
    );
    expect(onChange).toHaveBeenCalledWith({
      from: "2026-10-12",
      to: "2026-10-18",
    });
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Cette semaine" }),
      ).not.toBeInTheDocument(),
    );
  });

  it("applies a range picked in the calendar", async () => {
    const onChange = await openFilter();
    await userEvent.click(
      await screen.findByRole("button", { name: /20 octobre 2026/ }),
    );
    expect(onChange).toHaveBeenCalledWith({
      from: "2026-10-05",
      to: "2026-10-20",
    });
  });

  it("changes nothing when closed with Escape", async () => {
    const onChange = await openFilter();
    await screen.findByRole("button", { name: "Ce mois" });
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Ce mois" }),
      ).not.toBeInTheDocument(),
    );
    expect(onChange).not.toHaveBeenCalled();
  });
});
