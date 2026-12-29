import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { IdleLogout } from "./IdleLogout";

const expire = vi.fn();
vi.mock("../hooks/use-logout", () => ({
  useLogout: () => ({ expire, logout: vi.fn(), isPending: false }),
}));

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const MINUTE = 60_000;

describe("IdleLogout", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    expire.mockReset();
    localStorage.clear();
  });

  it("warns after 30 minutes without activity, with a countdown", async () => {
    render(<IdleLogout />);
    await wait(29 * MINUTE);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await wait(MINUTE + 1000);
    const dialog = screen.getByRole("dialog", {
      name: "Votre session va se fermer",
    });
    expect(dialog).toHaveTextContent("déconnecté(e) dans 59 s");
    expect(dialog).toHaveTextContent("Votre pointage en cours reste ouvert.");
    await wait(10_000);
    expect(dialog).toHaveTextContent("dans 49 s");
  });

  it("logs out when nobody answers", async () => {
    render(<IdleLogout />);
    await wait(31 * MINUTE);
    expect(expire).toHaveBeenCalledOnce();
  });

  it("starts again after any activity", async () => {
    render(<IdleLogout />);
    await wait(20 * MINUTE);
    fireEvent.keyDown(window, { key: "a" });
    await wait(20 * MINUTE);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("stays connected on request", async () => {
    render(<IdleLogout />);
    await wait(30 * MINUTE + 1000);
    fireEvent.click(screen.getByRole("button", { name: "Rester connecté" }));
    await wait(2 * MINUTE);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(expire).not.toHaveBeenCalled();
  });

  it("does not let a stray move close the warning", async () => {
    render(<IdleLogout />);
    await wait(30 * MINUTE + 1000);
    fireEvent.pointerDown(window);
    await wait(MINUTE);
    expect(expire).toHaveBeenCalledOnce();
  });

  it("logs out at once on request", async () => {
    render(<IdleLogout />);
    await wait(30 * MINUTE + 1000);
    fireEvent.click(screen.getByRole("button", { name: "Se déconnecter" }));
    expect(expire).toHaveBeenCalledOnce();
  });

  it("counts the activity of the other tabs", async () => {
    render(<IdleLogout />);
    await wait(30 * MINUTE + 1000);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    localStorage.setItem("tm.activity", String(Date.now()));
    await wait(1000);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
