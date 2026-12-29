import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Desk, Occupant } from "./office-model";

const renderer = vi.hoisted(() => ({
  dispose: vi.fn(),
  render: vi.fn(),
  setSize: vi.fn(),
  setPixelRatio: vi.fn(),
  failConstruction: false,
}));

// jsdom has no WebGL context, so the renderer is replaced by a stub.
vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();

  class FakeWebGLRenderer {
    constructor() {
      if (renderer.failConstruction) throw new Error("WebGL unavailable");
    }
    domElement = document.createElement("canvas");
    shadowMap = { enabled: false, type: 0 };
    setPixelRatio = renderer.setPixelRatio;
    setSize = renderer.setSize;
    render = renderer.render;
    dispose = renderer.dispose;
    forceContextLoss = vi.fn();
  }

  return { ...actual, WebGLRenderer: FakeWebGLRenderer };
});

import { OfficeMap3D } from "./OfficeMap3D";

const SIZE = { width: 800, height: 600 };

const ada: Occupant = { id: "ada", name: "Ada Lovelace", pole: "IT" };
const grace: Occupant = { id: "grace", name: "Grace Hopper", pole: "" };

const deskOf = (index: number, occupant: Occupant | null = null): Desk => ({
  id: `desk-${index}`,
  index,
  occupant,
});

/** Four desks: Ada on desk 0, Grace on desk 2, desks 1 and 3 free. */
const officeDesks = (): Desk[] => [
  deskOf(0, ada),
  deskOf(1),
  deskOf(2, grace),
  deskOf(3),
];

/**
 * Moves the pointer over the canvas until a desk answers. Returns the
 * position where the desk was found, or null.
 */
function findDeskPoint(
  canvas: HTMLElement,
): { clientX: number; clientY: number } | null {
  for (let y = 0; y < SIZE.height; y += 12)
    for (let x = 0; x < SIZE.width; x += 12) {
      fireEvent.pointerMove(canvas, { clientX: x, clientY: y, buttons: 0 });
      if (canvas.style.cursor === "pointer") return { clientX: x, clientY: y };
    }
  return null;
}

beforeEach(() => {
  vi.clearAllMocks();
  renderer.failConstruction = false;
  // Real renderers refresh world matrices on each frame; the stub must too,
  // or the desk pads would not be where the raycaster looks for them.
  renderer.render.mockImplementation((scene: THREE.Scene) =>
    scene.updateMatrixWorld(),
  );
  // Missing from jsdom, used by the orbit controls.
  HTMLElement.prototype.setPointerCapture = vi.fn();
  HTMLElement.prototype.releasePointerCapture = vi.fn();
  document.documentElement.dataset.reduceMotion = "true";
  vi.spyOn(
    HTMLCanvasElement.prototype,
    "getBoundingClientRect",
  ).mockReturnValue(new DOMRect(0, 0, SIZE.width, SIZE.height));
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(
    SIZE.width,
  );
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(
    SIZE.height,
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * Makes jsdom report a WebGL context, or none. The 2D context stays missing,
 * so the name labels are skipped as they are without a real canvas.
 */
const givenWebGL = (available: boolean) =>
  vi
    .spyOn(HTMLCanvasElement.prototype, "getContext")
    .mockImplementation((type: string) =>
      available && type.startsWith("webgl") ? ({} as RenderingContext) : null,
    );

const summary = () => screen.getByText(/postes ·/);
/** The polite live region under the map, which names the selected desk. */
const liveRegion = (container: HTMLElement) =>
  container.querySelector('p[aria-live="polite"]') as HTMLElement;

const planGroup = () => screen.queryByRole("group", { name: "Plan du bureau" });
const deskButtons = () => {
  const plan = planGroup();
  return plan ? within(plan).queryAllByRole("button") : [];
};

describe("OfficeMap3D, summary", () => {
  it("counts the desks, free and taken", () => {
    givenWebGL(false);
    render(<OfficeMap3D desks={officeDesks()} />);

    expect(summary()).toHaveTextContent("4 postes · 2 libres · 2 occupés");
  });

  it("shows an empty plan when there are no desks", () => {
    givenWebGL(false);
    render(<OfficeMap3D desks={[]} />);

    expect(summary()).toHaveTextContent("0 postes · 0 libres · 0 occupés");
    expect(deskButtons()).toHaveLength(0);
    expect(
      screen.getByText("Sélectionnez un poste pour voir son occupant."),
    ).toBeInTheDocument();
  });
});

describe("OfficeMap3D, view mode", () => {
  it("falls back to the 2D plan when WebGL is missing", () => {
    givenWebGL(false);
    const { container } = render(<OfficeMap3D desks={officeDesks()} />);

    expect(planGroup()).toBeInTheDocument();
    expect(container.querySelector("canvas")).toBeNull();
    expect(renderer.render).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Plan 2D" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("draws the 3D scene by default when WebGL is available", () => {
    givenWebGL(true);
    const { container } = render(<OfficeMap3D desks={officeDesks()} />);

    const canvas = container.querySelector("canvas");
    expect(canvas).not.toBeNull();
    expect(canvas).toHaveAttribute("aria-hidden", "true");
    expect(renderer.render).toHaveBeenCalled();
    expect(planGroup()).toBeNull();
    expect(screen.getByRole("button", { name: "3D" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("explains that 3D is unavailable when the scene cannot be built", () => {
    givenWebGL(true);
    renderer.failConstruction = true;
    const { container } = render(<OfficeMap3D desks={officeDesks()} />);

    expect(container).toHaveTextContent(
      "La vue 3D n'est pas disponible sur ce navigateur. Utilisez le plan 2D.",
    );
    expect(container.querySelector("canvas")).toBeNull();
  });

  it("switches to the plan and releases the 3D renderer", async () => {
    const user = userEvent.setup();
    givenWebGL(true);
    const { container } = render(<OfficeMap3D desks={officeDesks()} />);

    await user.click(screen.getByRole("button", { name: "Plan 2D" }));

    expect(renderer.dispose).toHaveBeenCalled();
    expect(container.querySelector("canvas")).toBeNull();
    expect(planGroup()).toBeInTheDocument();
    expect(deskButtons()).toHaveLength(4);
  });

  it("goes back to 3D and draws the scene again", async () => {
    const user = userEvent.setup();
    givenWebGL(true);
    const { container } = render(<OfficeMap3D desks={officeDesks()} />);
    await user.click(screen.getByRole("button", { name: "Plan 2D" }));
    renderer.render.mockClear();

    await user.click(screen.getByRole("button", { name: "3D" }));

    expect(container.querySelector("canvas")).not.toBeNull();
    expect(renderer.render).toHaveBeenCalled();
    expect(planGroup()).toBeNull();
  });

  it("rebuilds the scene when the desks change", () => {
    givenWebGL(true);
    const { rerender } = render(<OfficeMap3D desks={officeDesks()} />);
    renderer.dispose.mockClear();

    rerender(<OfficeMap3D desks={[deskOf(0)]} />);

    expect(renderer.dispose).toHaveBeenCalledTimes(1);
    expect(renderer.render).toHaveBeenCalled();
    expect(summary()).toHaveTextContent("1 postes · 1 libres · 0 occupés");
  });

  it("releases the renderer on unmount", () => {
    givenWebGL(true);
    const { unmount } = render(<OfficeMap3D desks={officeDesks()} />);

    unmount();

    expect(renderer.dispose).toHaveBeenCalled();
  });
});

describe("OfficeMap3D, 2D plan", () => {
  beforeEach(() => givenWebGL(false));

  it("draws one tile per desk, with occupant initials or Libre", () => {
    render(<OfficeMap3D desks={officeDesks()} />);

    expect(
      screen.getByRole("button", { name: "Poste 1 : Ada Lovelace · IT" }),
    ).toHaveTextContent("Poste 1AL");
    expect(
      screen.getByRole("button", { name: "Poste 2 : Libre" }),
    ).toHaveTextContent("Libre");
    expect(
      screen.getByRole("button", { name: "Poste 3 : Grace Hopper" }),
    ).toHaveTextContent("GH");
    expect(deskButtons()).toHaveLength(4);
  });

  it.each([
    ["Libres", ["Poste 2", "Poste 4"]],
    ["Occupés", ["Poste 1", "Poste 3"]],
    ["Tous", ["Poste 1", "Poste 2", "Poste 3", "Poste 4"]],
  ])("the %s filter shows the matching desks", async (filter, labels) => {
    const user = userEvent.setup();
    render(<OfficeMap3D desks={officeDesks()} />);

    await user.click(screen.getByRole("button", { name: filter }));

    const names = deskButtons().map((button) => button.textContent ?? "");
    expect(names).toHaveLength(labels.length);
    labels.forEach((label, position) =>
      expect(names[position]).toContain(label),
    );
  });

  it("keeps the summary counts whatever the filter", async () => {
    const user = userEvent.setup();
    render(<OfficeMap3D desks={officeDesks()} />);

    await user.click(screen.getByRole("button", { name: "Libres" }));

    expect(summary()).toHaveTextContent("4 postes · 2 libres · 2 occupés");
  });

  it("selects an occupied desk on click and names its occupant", async () => {
    const user = userEvent.setup();
    const { container } = render(<OfficeMap3D desks={officeDesks()} />);

    await user.click(
      screen.getByRole("button", { name: "Poste 1 : Ada Lovelace · IT" }),
    );

    expect(
      screen.getByRole("button", { name: "Poste 1 : Ada Lovelace · IT" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(liveRegion(container)).toHaveTextContent(
      "Poste 1 — Ada Lovelace · IT",
    );
  });

  it("says a free desk is free when selected", async () => {
    const user = userEvent.setup();
    const { container } = render(<OfficeMap3D desks={officeDesks()} />);

    await user.click(screen.getByRole("button", { name: "Poste 2 : Libre" }));

    expect(liveRegion(container)).toHaveTextContent("Poste 2 — Libre");
    expect(
      screen.getByRole("button", { name: "Poste 2 : Libre" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", { name: "Poste 1 : Ada Lovelace · IT" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("selects a desk with the Enter key", async () => {
    const user = userEvent.setup();
    const { container } = render(<OfficeMap3D desks={officeDesks()} />);
    const desk = screen.getByRole("button", { name: "Poste 3 : Grace Hopper" });

    desk.focus();
    await user.keyboard("{Enter}");

    expect(desk).toHaveAttribute("aria-pressed", "true");
    expect(liveRegion(container)).toHaveTextContent("Poste 3 — Grace Hopper");
  });

  it("selects a desk with the space key too", () => {
    render(<OfficeMap3D desks={officeDesks()} />);
    const desk = screen.getByRole("button", { name: "Poste 4 : Libre" });

    fireEvent.keyDown(desk, { key: " " });

    expect(desk).toHaveAttribute("aria-pressed", "true");
  });

  it("ignores other keys on a desk", () => {
    render(<OfficeMap3D desks={officeDesks()} />);
    const desk = screen.getByRole("button", { name: "Poste 4 : Libre" });

    fireEvent.keyDown(desk, { key: "a" });

    expect(desk).toHaveAttribute("aria-pressed", "false");
  });

  it("keeps a selected desk selected across filter changes", async () => {
    const user = userEvent.setup();
    render(<OfficeMap3D desks={officeDesks()} />);
    await user.click(
      screen.getByRole("button", { name: "Poste 3 : Grace Hopper" }),
    );

    await user.click(screen.getByRole("button", { name: "Libres" }));
    await user.click(screen.getByRole("button", { name: "Occupés" }));

    expect(
      screen.getByRole("button", { name: "Poste 3 : Grace Hopper" }),
    ).toHaveAttribute("aria-pressed", "true");
  });
});

describe("OfficeMap3D, 3D picking", () => {
  it("names the desk clicked in the scene", () => {
    givenWebGL(true);
    const { container } = render(<OfficeMap3D desks={officeDesks()} />);
    const canvas = container.querySelector("canvas")!;

    const point = findDeskPoint(canvas);
    expect(point).not.toBeNull();
    fireEvent.pointerDown(canvas, point!);
    fireEvent.pointerUp(canvas, point!);

    expect(liveRegion(container)).toHaveTextContent(/^Poste \d/);
    expect(liveRegion(container)).not.toHaveTextContent(
      "Sélectionnez un poste",
    );
  });

  it("does not select a desk when the pointer was dragged", () => {
    givenWebGL(true);
    const { container } = render(<OfficeMap3D desks={officeDesks()} />);
    const canvas = container.querySelector("canvas")!;

    const point = findDeskPoint(canvas);
    expect(point).not.toBeNull();
    fireEvent.pointerDown(canvas, point!);
    fireEvent.pointerUp(canvas, {
      clientX: point!.clientX + 100,
      clientY: point!.clientY,
    });

    expect(liveRegion(container)).toHaveTextContent(
      "Sélectionnez un poste pour voir son occupant.",
    );
  });

  it("clears the hover cursor when the pointer leaves the scene", () => {
    givenWebGL(true);
    const { container } = render(<OfficeMap3D desks={officeDesks()} />);
    const canvas = container.querySelector("canvas")!;
    expect(findDeskPoint(canvas)).not.toBeNull();

    fireEvent.pointerLeave(canvas);

    expect(canvas.style.cursor).toBe("");
  });
});
