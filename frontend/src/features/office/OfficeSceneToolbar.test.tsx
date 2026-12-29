import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { OfficeSceneToolbar } from "./OfficeSceneToolbar";

const renderToolbar = (autoRotate = false) => {
  const props = {
    onPreset: vi.fn(),
    onZoom: vi.fn(),
    autoRotate,
    onToggleAutoRotate: vi.fn(),
  };
  render(<OfficeSceneToolbar {...props} />);
  return props;
};

describe("OfficeSceneToolbar", () => {
  it("is a named camera group with French labels", () => {
    renderToolbar();

    const group = screen.getByRole("group", { name: "Caméra" });
    const buttons = within(group).getAllByRole("button");
    // Icon buttons have no text, their accessible name is the label.
    expect(
      buttons.map((button) => button.textContent || button.ariaLabel),
    ).toEqual([
      "Isométrique",
      "Dessus",
      "Frontale",
      "Panoramique",
      "Zoom avant",
      "Zoom arrière",
    ]);
    expect(
      within(group).getByRole("button", { name: "Zoom avant" }),
    ).toBeInTheDocument();
    expect(
      within(group).getByRole("button", { name: "Zoom arrière" }),
    ).toBeInTheDocument();
  });

  it.each([
    ["Isométrique", "isometric"],
    ["Dessus", "top"],
    ["Frontale", "front"],
  ])("moves the camera to the %s preset", async (label, preset) => {
    const user = userEvent.setup();
    const props = renderToolbar();

    await user.click(screen.getByRole("button", { name: label }));

    expect(props.onPreset).toHaveBeenCalledTimes(1);
    expect(props.onPreset).toHaveBeenCalledWith(preset);
    expect(props.onZoom).not.toHaveBeenCalled();
  });

  it("zooms in and out from the icon buttons", async () => {
    const user = userEvent.setup();
    const props = renderToolbar();

    await user.click(screen.getByRole("button", { name: "Zoom avant" }));
    await user.click(screen.getByRole("button", { name: "Zoom arrière" }));

    expect(props.onZoom.mock.calls).toEqual([["in"], ["out"]]);
    expect(props.onPreset).not.toHaveBeenCalled();
  });

  it("toggles the panoramic rotation", async () => {
    const user = userEvent.setup();
    const props = renderToolbar();

    await user.click(screen.getByRole("button", { name: "Panoramique" }));

    expect(props.onToggleAutoRotate).toHaveBeenCalledTimes(1);
    expect(props.onPreset).not.toHaveBeenCalled();
  });

  it("shows the panoramic toggle as pressed only while auto-rotate is on", () => {
    const { unmount } = render(
      <OfficeSceneToolbar
        onPreset={vi.fn()}
        onZoom={vi.fn()}
        autoRotate
        onToggleAutoRotate={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "Panoramique" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    unmount();

    render(
      <OfficeSceneToolbar
        onPreset={vi.fn()}
        onZoom={vi.fn()}
        autoRotate={false}
        onToggleAutoRotate={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "Panoramique" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("gives the presets and zoom buttons no pressed state", () => {
    renderToolbar(true);

    expect(screen.getByRole("button", { name: "Dessus" })).not.toHaveAttribute(
      "aria-pressed",
    );
    expect(
      screen.getByRole("button", { name: "Zoom avant" }),
    ).not.toHaveAttribute("aria-pressed");
  });

  it("runs the actions from the keyboard", async () => {
    const user = userEvent.setup();
    const props = renderToolbar();

    await user.tab();
    expect(screen.getByRole("button", { name: "Isométrique" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(props.onPreset).toHaveBeenLastCalledWith("isometric");

    await user.tab();
    await user.tab();
    await user.tab();
    expect(screen.getByRole("button", { name: "Panoramique" })).toHaveFocus();
    await user.keyboard(" ");
    expect(props.onToggleAutoRotate).toHaveBeenCalledTimes(1);

    await user.tab();
    await user.tab();
    expect(screen.getByRole("button", { name: "Zoom arrière" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(props.onZoom).toHaveBeenCalledWith("out");
  });
});
