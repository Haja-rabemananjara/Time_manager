import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ForgotPasswordPage from "./ForgotPasswordPage";
import ResetPasswordPage from "./ResetPasswordPage";

const LINK = "/nouveau-mot-de-passe#user-1.token-1";
const PASSWORD = "Un-nouveau-secret-42";

let answer: () => Promise<Response>;
const calls: [string, unknown][] = [];

const refused = (code: string, message: string) =>
  new Response(JSON.stringify({ error: { code, message } }), { status: 400 });

beforeEach(() => {
  localStorage.clear();
  calls.length = 0;
  answer = async () => new Response(null, { status: 204 });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, options?: RequestInit) => {
      // The weather of the brand panel.
      if (!url.includes("/auth/")) return new Response("{}", { status: 500 });
      calls.push([url, JSON.parse(String(options?.body))]);
      return answer();
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

describe("ForgotPasswordPage", () => {
  const ask = (email: string) => {
    render(<ForgotPasswordPage />, { wrapper: MemoryRouter });
    type("Adresse e-mail", email);
    press("Envoyer le lien");
  };

  it("asks for a link and never says whether the account exists", async () => {
    ask("lea@primebank.fr");
    expect(
      await screen.findByText(/Si un compte existe pour/),
    ).toBeInTheDocument();
    expect(calls).toEqual([
      ["/api/v1/auth/forgot-password", { email: "lea@primebank.fr" }],
    ]);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("refuses a wrong address without calling the server", async () => {
    ask("lea");
    expect(await screen.findByRole("alert")).toHaveTextContent("pas valide");
    expect(calls).toEqual([]);
  });

  it.each([
    [429, "Trop de demandes"],
    [500, "Une erreur est survenue"],
  ])("explains an answer %i", async (status, message) => {
    answer = async () => new Response("no json", { status });
    ask("lea@primebank.fr");
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });

  it("explains a network failure", async () => {
    answer = () => Promise.reject(new TypeError("Failed to fetch"));
    ask("lea@primebank.fr");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Impossible de joindre le serveur",
    );
  });
});

describe("ResetPasswordPage", () => {
  const open = (path = LINK) =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <ResetPasswordPage />
      </MemoryRouter>,
    );
  const choose = (password: string, confirm = password) => {
    open();
    type("Nouveau mot de passe", password);
    type("Confirmer le mot de passe", confirm);
    press("Changer le mot de passe");
  };

  it("changes the password and forgets the session of this browser", async () => {
    localStorage.setItem("tm.refresh", "old");
    choose(PASSWORD);
    expect(
      await screen.findByRole("link", { name: "Se connecter" }),
    ).toHaveAttribute("href", "/connexion");
    expect(calls).toEqual([
      [
        "/api/v1/auth/reset-password",
        { uid: "user-1", token: "token-1", new_password: PASSWORD },
      ],
    ]);
    expect(localStorage.getItem("tm.refresh")).toBeNull();
  });

  it("welcomes a new person who creates a first password", async () => {
    open("/nouveau-mot-de-passe?invitation=1#user-1.token:1");
    expect(
      screen.getByRole("heading", { name: "Créer mon mot de passe" }),
    ).toBeInTheDocument();
    type("Nouveau mot de passe", PASSWORD);
    type("Confirmer le mot de passe", PASSWORD);
    press("Créer mon mot de passe");

    expect(
      await screen.findByText(/Votre mot de passe est créé/),
    ).toBeInTheDocument();
    expect(calls).toEqual([
      [
        "/api/v1/auth/reset-password",
        { uid: "user-1", token: "token:1", new_password: PASSWORD },
      ],
    ]);
  });

  it("wants the same password twice", async () => {
    choose(PASSWORD, "autre-chose");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "ne correspondent pas",
    );
    expect(calls).toEqual([]);
  });

  it("shows why the server refuses the password", async () => {
    answer = async () =>
      refused("invalid", "Ce mot de passe est trop courant.");
    choose(PASSWORD);
    expect(await screen.findByRole("alert")).toHaveTextContent("trop courant");
  });

  it("offers a new link when this one is dead", async () => {
    answer = async () => refused("invalid_link", "Lien mort.");
    choose(PASSWORD);
    expect(
      await screen.findByRole("link", { name: "Demander un nouveau lien" }),
    ).toHaveAttribute("href", "/mot-de-passe-oublie");
  });

  it("offers a new link when the address is cut", () => {
    open("/nouveau-mot-de-passe");
    expect(screen.getByRole("status")).toHaveTextContent("plus valable");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
