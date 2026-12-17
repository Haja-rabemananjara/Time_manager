import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PushToggle } from "./PushToggle";

const enable = vi.fn();
const disable = vi.fn();
let hookState: {
  status: string;
  isPending: boolean;
  error: string | null;
};

vi.mock("./use-push", () => ({
  usePush: () => ({ ...hookState, enable, disable }),
}));

describe("PushToggle", () => {
  beforeEach(() => {
    enable.mockReset();
    disable.mockReset();
    hookState = { status: "default", isPending: false, error: null };
  });

  it("enables notifications when switched on", () => {
    render(<PushToggle />);
    const toggle = screen.getByRole("switch", {
      name: "Notifications push sur cet appareil",
    });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(toggle);
    expect(enable).toHaveBeenCalledTimes(1);
  });

  it("disables notifications when switched off", () => {
    hookState.status = "subscribed";
    render(<PushToggle />);
    const toggle = screen.getByRole("switch", {
      name: "Notifications push sur cet appareil",
    });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(toggle);
    expect(disable).toHaveBeenCalledTimes(1);
  });

  it("is locked and explains what to do when denied", () => {
    hookState.status = "denied";
    render(<PushToggle />);
    const toggle = screen.getByRole("switch") as HTMLButtonElement;
    expect(toggle.disabled).toBe(true);
    expect(screen.getByText(/réglages de votre navigateur/)).toBeTruthy();
  });

  it("is locked while a request is pending", () => {
    hookState.isPending = true;
    render(<PushToggle />);
    expect((screen.getByRole("switch") as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("explains when push is unsupported", () => {
    hookState.status = "unsupported";
    render(<PushToggle />);
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.getByText(/ne sont pas disponibles/)).toBeTruthy();
  });

  it("shows the error as an alert", () => {
    hookState.error = "Impossible d'activer les notifications.";
    render(<PushToggle />);
    expect(screen.getByRole("alert").textContent).toContain("Impossible");
  });
});
