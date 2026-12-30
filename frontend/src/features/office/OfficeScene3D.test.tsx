import { act, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import type * as THREE from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Desk, Occupant } from "./office-model";

const renderer = vi.hoisted(() => ({
  fail: false,
  dispose: vi.fn(),
  render: vi.fn(),
  setSize: vi.fn(),
  setPixelRatio: vi.fn(),
}));

// jsdom has no WebGL context, so the renderer is replaced by a stub.
vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();

  class FakeWebGLRenderer {
    constructor() {
      if (renderer.fail) throw new Error("Error creating WebGL context.");
    }
    domElement = document.createElement("canvas");
    shadowMap = { enabled: false, type: 0 };
    setPixelRatio = renderer.setPixelRatio;
    setSize = renderer.setSize;
    render = renderer.render;
    dispose = renderer.dispose;
  }

  return { ...actual, WebGLRenderer: FakeWebGLRenderer };
});

import {
  OfficeScene3D,
  type OfficeSceneHandle,
  WEBGL_MISSING,
} from "./OfficeScene3D";

const SIZE = { width: 800, height: 600 };

const deskOf = (index: number, occupant: Occupant | null): Desk => ({
  id: `desk-${index}`,
  index,
  occupant,
});
const ada: Occupant = {
  id: "ada",
  name: "Ada Lovelace",
  pole: "IT",
  role: "manager",
  status: "remote",
  teams: ["Plateforme"],
  pending: true,
};

/** Camera and scene of the last frame drawn. */
const lastFrame = () => {
  const [scene, camera] = renderer.render.mock.lastCall as [
    THREE.Scene,
    THREE.PerspectiveCamera,
  ];
  return { scene, camera };
};

/** Moves the pointer over the canvas until something answers. */
function sweep(canvas: HTMLElement, found: () => boolean): boolean {
  for (let y = 0; y < SIZE.height; y += 12)
    for (let x = 0; x < SIZE.width; x += 12) {
      fireEvent.pointerMove(canvas, { clientX: x, clientY: y, buttons: 0 });
      if (found()) return true;
    }
  return false;
}

beforeEach(() => {
  vi.clearAllMocks();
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

describe("OfficeScene3D", () => {
  it("releases the renderer on unmount", () => {
    const { unmount } = render(<OfficeScene3D />);
    unmount();

    expect(renderer.dispose).toHaveBeenCalled();
  });

  it("redraws the office when the desks change", () => {
    const { rerender } = render(<OfficeScene3D desks={[]} />);
    renderer.render.mockClear();

    rerender(<OfficeScene3D desks={[deskOf(0, null)]} />);

    expect(renderer.render).toHaveBeenCalled();
  });
});

describe("OfficeScene3D, tooltip", () => {
  it("gives the name, roles, team and status of the person hovered", () => {
    const { container } = render(<OfficeScene3D desks={[deskOf(0, ada)]} />);
    const canvas = container.querySelector("canvas")!;
    expect(screen.queryByText("Ada Lovelace")).toBeNull();

    expect(sweep(canvas, () => !!screen.queryByText("Ada Lovelace"))).toBe(
      true,
    );
    expect(screen.getByText("Manager")).toBeInTheDocument();
    expect(screen.getByText("Plateforme")).toBeInTheDocument();
    expect(screen.getByText("En télétravail")).toBeInTheDocument();
    expect(
      screen.getByText("Demande de télétravail en attente"),
    ).toBeInTheDocument();

    fireEvent.pointerLeave(canvas);
    expect(screen.queryByText("Ada Lovelace")).toBeNull();
  });

  it("opens the person clicked", () => {
    const onSelectPerson = vi.fn();
    const { container } = render(
      <OfficeScene3D
        desks={[deskOf(0, ada)]}
        onSelectPerson={onSelectPerson}
      />,
    );
    const canvas = container.querySelector("canvas")!;
    let at = { clientX: 0, clientY: 0 };
    canvas.addEventListener("pointermove", (event) => {
      at = { clientX: event.clientX, clientY: event.clientY };
    });
    sweep(canvas, () => !!screen.queryByText("Ada Lovelace"));

    fireEvent.pointerDown(canvas, at);
    fireEvent.pointerUp(canvas, at);

    expect(onSelectPerson).toHaveBeenCalledWith("ada");
  });
});

describe("OfficeScene3D, camera", () => {
  it("starts on the overview and comes back to it", () => {
    const ref = createRef<OfficeSceneHandle>();
    render(<OfficeScene3D ref={ref} desks={[deskOf(0, ada)]} />);
    const home = lastFrame().camera.position.clone();

    act(() => ref.current!.focusFloor(0, 2, "it"));
    expect(lastFrame().camera.position.distanceTo(home)).toBeGreaterThan(5);

    act(() => ref.current!.moveCamera("overview"));
    expect(lastFrame().camera.position.distanceTo(home)).toBeCloseTo(0, 5);
  });

  it("opens the building above the floor in focus, then closes it", () => {
    const ref = createRef<OfficeSceneHandle>();
    render(<OfficeScene3D ref={ref} desks={[deskOf(0, ada)]} />);
    const storeys = () => {
      const visible: boolean[] = [];
      lastFrame().scene.traverse((node) => {
        if (typeof node.userData.storey === "number")
          visible[node.userData.storey] = node.visible;
      });
      return visible;
    };
    // Five floors, and the roof.
    const all = [true, true, true, true, true, true];
    expect(storeys()).toEqual(all);

    act(() => ref.current!.focusFloor(0, 1));
    expect(storeys()).toEqual([true, true, false, false, false, false]);

    act(() => ref.current!.moveCamera("overview"));
    expect(storeys()).toEqual(all);
  });

  it("never slides sideways: a right-button drag moves nothing", () => {
    const { container } = render(<OfficeScene3D desks={[deskOf(0, ada)]} />);
    const canvas = container.querySelector("canvas")!;
    const drag = (button: number) => {
      const pointer = { pointerId: 1, pointerType: "mouse", button };
      const start = lastFrame().camera.position.clone();
      fireEvent.pointerDown(canvas, { ...pointer, clientX: 400, clientY: 300 });
      fireEvent.pointerMove(canvas.ownerDocument, {
        ...pointer,
        buttons: 1,
        clientX: 500,
        clientY: 300,
      });
      fireEvent.pointerMove(canvas, {
        ...pointer,
        buttons: 1,
        clientX: 520,
        clientY: 300,
      });
      fireEvent.pointerUp(canvas, { ...pointer, clientX: 520, clientY: 300 });
      return lastFrame().camera.position.distanceTo(start);
    };

    expect(drag(0)).toBeGreaterThan(0.1); // The left button does orbit.
    expect(drag(2)).toBeCloseTo(0, 6);
  });
});

describe("OfficeScene3D without WebGL", () => {
  it("says so instead of breaking the page", () => {
    renderer.fail = true;
    try {
      const { unmount } = render(<OfficeScene3D desks={[]} />);
      expect(screen.getByText(WEBGL_MISSING)).toBeInTheDocument();
      unmount();
      expect(screen.queryByText(WEBGL_MISSING)).not.toBeInTheDocument();
    } finally {
      renderer.fail = false;
    }
  });
});
