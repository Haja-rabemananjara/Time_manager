import { act, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { announceSessionExpired } from "@/lib/session";

import { OutsideNavigation } from "./OutsideNavigation";

const Where = () => <p>{useLocation().pathname}</p>;

const open = () =>
  render(
    <MemoryRouter initialEntries={["/planning"]}>
      <OutsideNavigation />
      <Where />
    </MemoryRouter>,
  );

describe("OutsideNavigation", () => {
  let worker: EventTarget;

  beforeEach(() => {
    worker = new EventTarget();
    Object.defineProperty(navigator, "serviceWorker", {
      value: worker,
      configurable: true,
    });
  });
  afterEach(() => {
    Reflect.deleteProperty(navigator, "serviceWorker");
  });

  const receive = (data: unknown) =>
    act(() => {
      worker.dispatchEvent(new MessageEvent("message", { data }));
    });

  it("shows the login page when the session is refused", () => {
    open();
    act(() => announceSessionExpired());
    expect(screen.getByText("/connexion")).toBeInTheDocument();
  });

  it("opens the page of a clicked notification", () => {
    open();
    receive({ type: "navigate", url: "/accueil" });
    expect(screen.getByText("/accueil")).toBeInTheDocument();
  });

  it.each([
    { type: "navigate", url: "https://example.com" },
    { type: "navigate", url: "//example.com" },
    { type: "navigate" },
    { type: "other", url: "/accueil" },
    null,
  ])("ignores %j", (data) => {
    open();
    receive(data);
    expect(screen.getByText("/planning")).toBeInTheDocument();
  });

  it("works in a browser without service worker", () => {
    Reflect.deleteProperty(navigator, "serviceWorker");
    open();
    act(() => announceSessionExpired());
    expect(screen.getByText("/connexion")).toBeInTheDocument();
  });
});
