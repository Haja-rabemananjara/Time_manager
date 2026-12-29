import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LoginPage } from "./LoginPage";

function setScreen(desktop: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockReturnValue({
      matches: desktop,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  );
}

describe("LoginPage", () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            current: { temperature_2m: 20, weather_code: 0, is_day: 1 },
          }),
        ),
      ),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it("shows the brand panel with the day timeline on desktop", async () => {
    setScreen(true);
    render(<LoginPage />);
    expect(
      screen.getByRole("heading", { name: "Connexion" }),
    ).toBeInTheDocument();
    expect(await screen.findByText(/Paris 20°/)).toBeInTheDocument();
    expect(
      screen.getByRole("figure", { name: /Journée de travail de 8 h à 18 h/ }),
    ).toBeInTheDocument();
  });

  it("shows the compact header on mobile", async () => {
    setScreen(false);
    render(<LoginPage />);
    expect(
      screen.getByRole("heading", { name: "Connexion" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Il est/)).toBeInTheDocument();
    expect(await screen.findByText(/Paris 20°/)).toBeInTheDocument();
  });

  it("says when the last session ended for inactivity", () => {
    render(<LoginPage expired />);
    expect(screen.getByRole("note")).toHaveTextContent(
      "Vous avez été déconnecté(e) après 30 minutes sans activité.",
    );
  });

  it("says nothing on a normal visit", () => {
    render(<LoginPage />);
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });
});
