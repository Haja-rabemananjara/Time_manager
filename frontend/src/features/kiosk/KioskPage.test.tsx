import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { checkA11y } from "@/test/axe";

import { fetchKioskCode, KioskRevoked, readKioskKey } from "./api";
import KioskPage from "./KioskPage";

vi.mock("./api", async (original) => ({
  ...(await original<typeof import("./api")>()),
  fetchKioskCode: vi.fn(),
}));
const mockedFetch = vi.mocked(fetchKioskCode);

const CODE = { code: "482193", expires_in: 18, kiosk: "Accueil" };

const show = (entry = "/kiosk") =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <KioskPage />
    </MemoryRouter>,
  );

describe("KioskPage", () => {
  beforeEach(() => {
    localStorage.clear();
    mockedFetch.mockReset();
  });
  afterEach(() => localStorage.clear());

  it("asks for the key once, then shows the code and its QR", async () => {
    mockedFetch.mockResolvedValue(CODE);
    show();

    await userEvent.type(screen.getByLabelText("Clé de la borne"), "secret");
    await userEvent.click(
      screen.getByRole("button", { name: "Activer la borne" }),
    );

    expect(await screen.findByText("482 193")).toBeVisible();
    expect(screen.getByText("Accueil")).toBeVisible();
    expect(
      screen.getByRole("img", { name: "QR code de pointage" }),
    ).toBeVisible();
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "18",
    );
    expect(readKioskKey()).toBe("secret");
    expect(mockedFetch).toHaveBeenCalledWith("secret");
  });

  it("does nothing with an empty key", async () => {
    show();
    await userEvent.click(
      screen.getByRole("button", { name: "Activer la borne" }),
    );
    expect(readKioskKey()).toBeNull();
  });

  it("starts from the saved key without asking again", async () => {
    localStorage.setItem("tm.kiosk", "saved");
    mockedFetch.mockResolvedValue(CODE);
    const { container } = show();

    expect(await screen.findByText("482 193")).toBeVisible();
    expect(await checkA11y(container)).toHaveNoViolations();
  });

  it("says when the network is lost", async () => {
    localStorage.setItem("tm.kiosk", "saved");
    mockedFetch.mockRejectedValue(new Error("offline"));
    show();

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Connexion perdue",
    );
  });

  it("offers a new key when the old one is refused", async () => {
    localStorage.setItem("tm.kiosk", "old");
    mockedFetch.mockRejectedValue(new KioskRevoked());
    show();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Borne désactivée",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Saisir une nouvelle clé" }),
    );

    expect(screen.getByLabelText("Clé de la borne")).toBeVisible();
    expect(readKioskKey()).toBeNull();
  });

  it("forgets the key when opened with ?reset", () => {
    localStorage.setItem("tm.kiosk", "old");
    show("/kiosk?reset");

    expect(screen.getByLabelText("Clé de la borne")).toBeVisible();
    expect(readKioskKey()).toBeNull();
  });
});
