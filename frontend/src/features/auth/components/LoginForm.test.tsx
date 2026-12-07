import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LoginForm } from "./LoginForm";

const tokens = { access: "access-token", refresh: "refresh-token" };

function renderForm() {
  const onSuccess = vi.fn();
  const onMicrosoftLogin = vi.fn();
  render(
    <LoginForm onSuccess={onSuccess} onMicrosoftLogin={onMicrosoftLogin} />,
  );
  return { onSuccess, onMicrosoftLogin };
}

async function fillAndSubmit(
  email = "lauren@primebank.fr",
  password = "secret",
) {
  await userEvent.type(screen.getByLabelText("Adresse e-mail"), email);
  await userEvent.type(screen.getByLabelText("Mot de passe"), password);
  await userEvent.click(screen.getByRole("button", { name: /Se connecter/ }));
}

describe("LoginForm", () => {
  afterEach(() => vi.unstubAllGlobals());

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

  it("starts the Microsoft sign-in", async () => {
    const { onMicrosoftLogin } = renderForm();
    await userEvent.click(
      screen.getByRole("button", { name: /Continuer avec Microsoft/ }),
    );
    expect(onMicrosoftLogin).toHaveBeenCalled();
  });

  it("hides the Microsoft button while Microsoft sign-in is not wired", () => {
    render(<LoginForm onSuccess={vi.fn()} />);
    expect(
      screen.queryByRole("button", { name: /Continuer avec Microsoft/ }),
    ).not.toBeInTheDocument();
  });
});
