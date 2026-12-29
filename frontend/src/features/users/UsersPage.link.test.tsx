import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { checkA11y } from "@/test/axe";
import { fakeToken } from "@/test/fake-token";
import {
  json,
  marie,
  mockedFetch,
  page,
  renderPage,
} from "@/test/fixtures/users";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));

const paul = { ...marie, id: "u2", first_name: "Paul", last_name: "Martin" };

describe("UsersPage opened on one account", () => {
  beforeEach(() => {
    sessionStorage.setItem("tm.access", fakeToken("admin"));
    mockedFetch.mockImplementation(async (path) =>
      path === "/v1/users/u1/" ? json(marie) : json(page([marie, paul])),
    );
  });
  afterEach(() => {
    mockedFetch.mockReset();
    sessionStorage.clear();
  });

  it("shows that account alone, and says so", async () => {
    const { container } = renderPage("/utilisateurs?compte=u1");

    expect(await screen.findByText("Marie Dupont")).toBeInTheDocument();
    expect(mockedFetch.mock.calls).toEqual([["/v1/users/u1/"]]);
    expect(screen.getByText(/Un seul compte est affiché/)).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(await checkA11y(container)).toHaveNoViolations();
  });

  it("goes back to the whole list", async () => {
    renderPage("/utilisateurs?compte=u1");
    await screen.findByText("Marie Dupont");

    await userEvent.click(
      screen.getByRole("link", { name: "Voir tous les comptes" }),
    );

    expect(await screen.findByText("Paul Martin")).toBeInTheDocument();
    expect(screen.getByRole("searchbox")).toBeInTheDocument();
  });

  it("says when the account does not exist", async () => {
    mockedFetch.mockImplementation(async () => json({}, 404));
    renderPage("/utilisateurs?compte=gone");

    expect(
      await screen.findByText("Ce compte n'existe pas ou n'existe plus."),
    ).toBeInTheDocument();
  });

  it("offers a retry when the server fails", async () => {
    mockedFetch.mockImplementation(async () => json({}, 500));
    renderPage("/utilisateurs?compte=u1");

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /Réessayer/ }),
      ).toBeInTheDocument(),
    );
  });
});
