import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { getMicrosoftIdToken, isMicrosoftLoginEnabled } from "../microsoft";
import { LoginForm } from "./LoginForm";

vi.mock("../microsoft", () => ({
  isMicrosoftLoginEnabled: vi.fn(() => true),
  getMicrosoftIdToken: vi.fn(),
  prepareMicrosoftLogin: vi.fn(),
}));
const mockedIdToken = vi.mocked(getMicrosoftIdToken);

const tokens = { access: "access-token", refresh: "refresh-token" };

function renderForm() {
  const onSuccess = vi.fn();
  render(<LoginForm onSuccess={onSuccess} />);
  return { onSuccess };
}

const microsoftButton = () =>
  screen.getByRole("button", { name: /Continuer avec Microsoft/ });

async function fillAndSubmit(
  email = "lauren@primebank.fr",
  password = "secret",
) {
  await userEvent.type(screen.getByLabelText("Adresse e-mail"), email);
  await userEvent.type(screen.getByLabelText("Mot de passe"), password);
  await userEvent.click(screen.getByRole("button", { name: /Se connecter/ }));
}

describe("LoginForm", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.mocked(isMicrosoftLoginEnabled).mockReturnValue(true);
  });

  it("asks for the e-mail and the password", async () => {
    renderForm();
    await userEvent.click(screen.getByRole("button", { name: /Se connecter/ }));
    expect(
      await screen.findByText("Saisissez votre adresse e-mail."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Saisissez votre mot de passe."),
    ).toBeInTheDocument();
  });

  it("rejects an invalid e-mail address", async () => {
    renderForm();
    await fillAndSubmit("pas-un-email");
    expect(
      await screen.findByText("Cette adresse e-mail n'est pas valide."),
    ).toBeInTheDocument();
  });

  it("returns the tokens and the remember choice on success", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(tokens), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { onSuccess } = renderForm();
    await userEvent.click(
      screen.getByLabelText("Rester connecté sur cet appareil"),
    );
    await fillAndSubmit();
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(tokens, true));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/auth/login",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it.each([
    [401, "E-mail ou mot de passe incorrect."],
    [429, "Trop de tentatives. Réessayez dans quelques minutes."],
    [500, "Une erreur est survenue. Réessayez dans un instant."],
  ])("explains a %i response", async (status, message) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status })),
    );
    const { onSuccess } = renderForm();
    await fillAndSubmit();
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it("explains when the server cannot be reached", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    renderForm();
    await fillAndSubmit();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Impossible de joindre le serveur.",
    );
  });

  it("shows and hides the password", async () => {
    renderForm();
    const password = screen.getByLabelText("Mot de passe");
    expect(password).toHaveAttribute("type", "password");
    await userEvent.click(
      screen.getByRole("button", { name: "Afficher le mot de passe" }),
    );
    expect(password).toHaveAttribute("type", "text");
  });

  it("offers Microsoft first, before the e-mail form", async () => {
    renderForm();
    await userEvent.tab();
    expect(microsoftButton()).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByLabelText("Adresse e-mail")).toHaveFocus();
  });

  it("submits the e-mail form with Enter, not the Microsoft sign-in", async () => {
    mockedIdToken.mockClear();
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(tokens), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { onSuccess } = renderForm();
    await userEvent.type(
      screen.getByLabelText("Adresse e-mail"),
      "lauren@primebank.fr",
    );
    await userEvent.type(
      screen.getByLabelText("Mot de passe"),
      "secret{Enter}",
    );
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(tokens, false));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/auth/login",
      expect.objectContaining({ method: "POST" }),
    );
    expect(mockedIdToken).not.toHaveBeenCalled();
  });

  it("signs in with Microsoft and keeps the remember choice", async () => {
    mockedIdToken.mockResolvedValue("microsoft-id-token");
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(tokens), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { onSuccess } = renderForm();
    await userEvent.click(
      screen.getByLabelText("Rester connecté sur cet appareil"),
    );
    await userEvent.click(microsoftButton());
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(tokens, true));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/auth/microsoft",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ id_token: "microsoft-id-token" }),
      }),
    );
  });

  it("refuses a Microsoft account PrimeBank does not know", async () => {
    mockedIdToken.mockResolvedValue("microsoft-id-token");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 401 })),
    );
    const { onSuccess } = renderForm();
    await userEvent.click(microsoftButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Ce compte Microsoft n'est pas autorisé.",
    );
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it("does nothing when the Microsoft window is closed", async () => {
    mockedIdToken.mockResolvedValue(null);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { onSuccess } = renderForm();
    await userEvent.click(microsoftButton());
    await waitFor(() => expect(microsoftButton()).toBeEnabled());
    expect(fetchMock).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("hides the Microsoft button when it is not set up", () => {
    vi.mocked(isMicrosoftLoginEnabled).mockReturnValue(false);
    renderForm();
    expect(
      screen.queryByRole("button", { name: /Continuer avec Microsoft/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("ou avec votre e-mail")).not.toBeInTheDocument();
  });
});
