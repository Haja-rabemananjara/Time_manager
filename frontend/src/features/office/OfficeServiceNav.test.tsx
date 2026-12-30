import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { OfficeServiceNav } from "./OfficeServiceNav";
import type { Occupant } from "./office-model";
import { headcounts } from "./office-scene/scene-filters";
import { SERVICE_TARGETS } from "./office-scene/services";

const occupant = (id: string, pole: string, status: Occupant["status"]) => ({
  id,
  name: id,
  pole,
  status,
});

function setup(props: Partial<Parameters<typeof OfficeServiceNav>[0]> = {}) {
  const handlers = {
    onSelect: vi.fn(),
    onOverview: vi.fn(),
    onSelectBuilding: vi.fn(),
  };
  render(
    <OfficeServiceNav
      activeKey={null}
      selectedBuilding={null}
      headcounts={headcounts([
        occupant("a", "Finance", "office"),
        occupant("b", "Finance", "leave"),
        occupant("c", "", "office"),
      ])}
      emptyText="Équipe vide"
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });

describe("OfficeServiceNav", () => {
  it("marks the overview as pressed when nothing is chosen", () => {
    setup();
    expect(button("Vue d'ensemble")).toHaveAttribute("aria-pressed", "true");
  });

  it("offers one button per team and marks the active one", () => {
    setup({ activeKey: "finance" });

    for (const target of SERVICE_TARGETS) {
      expect(button(new RegExp(`^${target.label}`))).toBeInTheDocument();
    }
    expect(button(/^Finance/)).toHaveAttribute("aria-pressed", "true");
    expect(button("Vue d'ensemble")).toHaveAttribute("aria-pressed", "false");
  });

  it("tells how many desks are occupied, or that the team is empty", () => {
    setup();
    expect(button(/^Finance.*1 au bureau sur 2 personnes/)).toBeInTheDocument();
    expect(button(/^IT.*Équipe vide/)).toBeInTheDocument();
  });

  it("does not count zero people at the office when the presence is unknown", () => {
    setup({ headcounts: headcounts([occupant("a", "IT", undefined)]) });
    expect(button(/^IT.*présence inconnue/)).toHaveTextContent("?/1");
  });

  it("hides the group without a pole when nobody is in it", () => {
    setup({ headcounts: headcounts([]) });
    expect(screen.queryByRole("button", { name: /Sans pôle/ })).toBeNull();
  });

  it("sends the chosen team, building or overview to the page", async () => {
    const user = userEvent.setup();
    const { onSelect, onSelectBuilding, onOverview } = setup({
      activeKey: "it",
    });

    await user.click(button(/^Ressources humaines/));
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({ key: "hr", label: "Ressources humaines" }),
    );
    await user.click(button("Siège social"));
    expect(onSelectBuilding).toHaveBeenCalledWith(0);
    await user.click(button("Vue d'ensemble"));
    expect(onOverview).toHaveBeenCalledTimes(1);
  });
});
