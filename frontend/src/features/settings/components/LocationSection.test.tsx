import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { checkA11y } from "@/test/axe";

import { mapLink } from "../use-live-location";
import { LocationSection } from "./LocationSection";

type Success = (position: GeolocationPosition) => void;
type Failure = (error: GeolocationPositionError) => void;

let onPosition: Success;
let onError: Failure;
const geolocation = {
  watchPosition: vi.fn((success: Success, failure: Failure) => {
    onPosition = success;
    onError = failure;
    return 1;
  }),
  clearWatch: vi.fn(),
};

const PARIS = {
  coords: { latitude: 48.856614, longitude: 2.3522219, accuracy: 14.6 },
  timestamp: new Date(2026, 11, 15, 14, 32, 5).getTime(),
} as GeolocationPosition;

describe("LocationSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, "geolocation", {
      value: geolocation,
      configurable: true,
    });
  });
  afterEach(() => {
    cleanup();
    // @ts-expect-error: jsdom has no geolocation; remove the fake one.
    delete navigator.geolocation;
  });

  it("asks nothing until the person starts it", () => {
    render(<LocationSection />);
    expect(
      screen.getByText(/elle n'est ni envoyée ni enregistrée/),
    ).toBeInTheDocument();
    expect(geolocation.watchPosition).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(
      "La recherche démarre seulement quand vous le demandez.",
    );
  });

  it("shows the live position, then stops on demand", async () => {
    render(<LocationSection />);
    await userEvent.click(
      screen.getByRole("button", { name: "Afficher ma position" }),
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Recherche de votre position…",
    );

    act(() => onPosition(PARIS));
    expect(screen.getByText("48,85661")).toBeInTheDocument();
    expect(screen.getByText("2,35222")).toBeInTheDocument();
    expect(screen.getByText("± 15 m")).toBeInTheDocument();
    expect(screen.getByText("14:32:05")).toBeInTheDocument();
    const link = screen.getByRole("link", {
      name: "Ouvrir dans une carte (nouvel onglet)",
    });
    expect(link).toHaveAttribute("href", mapLink(PARIS.coords as never));
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByRole("status")).toHaveTextContent(
      "Position suivie en direct.",
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Arrêter le suivi" }),
    );
    expect(geolocation.clearWatch).toHaveBeenCalledWith(1);
    expect(screen.queryByText("48,85661")).toBeNull();
  });

  it("explains a refusal and offers to retry", async () => {
    render(<LocationSection />);
    await userEvent.click(
      screen.getByRole("button", { name: "Afficher ma position" }),
    );
    act(() => onError({ code: 1 } as GeolocationPositionError));

    expect(screen.getByRole("status")).toHaveTextContent(
      /Vous avez refusé l'accès à votre position/,
    );
    await userEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(geolocation.watchPosition).toHaveBeenCalledTimes(2);
  });

  it("offers no button when the browser cannot locate", () => {
    // @ts-expect-error: simulate a browser without the API.
    delete navigator.geolocation;
    render(<LocationSection />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Votre navigateur ne sait pas donner votre position.",
    );
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("has no axe violations while tracking", async () => {
    const { container } = render(<LocationSection />);
    await userEvent.click(
      screen.getByRole("button", { name: "Afficher ma position" }),
    );
    act(() => onPosition(PARIS));
    expect(await checkA11y(container)).toHaveNoViolations();
  });
});

describe("mapLink", () => {
  it("centres OpenStreetMap on the position with a marker", () => {
    expect(
      mapLink({
        latitude: 48.856614,
        longitude: -2.3522219,
        accuracy: 5,
        at: 0,
      }),
    ).toBe(
      "https://www.openstreetmap.org/?mlat=48.856614&mlon=-2.352222#map=17/48.856614/-2.352222",
    );
  });
});
