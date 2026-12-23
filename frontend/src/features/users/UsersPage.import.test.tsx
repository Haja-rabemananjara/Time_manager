import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getCurrentUser } from "@/features/auth/token-storage";
import {
  json,
  marie,
  mockedFetch,
  page,
  renderPage,
} from "@/test/fixtures/users";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("@/features/auth/token-storage", async (original) => ({
  ...(await original<typeof import("@/features/auth/token-storage")>()),
  getCurrentUser: vi.fn(),
}));

const mockedUser = vi.mocked(getCurrentUser);

function signInAs(role: "admin" | "manager") {
  mockedUser.mockReturnValue({
    role,
    user_id: "actor",
  } as unknown as ReturnType<typeof getCurrentUser>);
}

const listCalls = () =>
  mockedFetch.mock.calls.filter(([path]) =>
    String(path).startsWith("/v1/users/?"),
  );

describe("UsersPage CSV import", () => {
  beforeEach(() => {
    mockedFetch.mockReset();
    mockedFetch.mockImplementation(async (path) =>
      path === "/v1/users/import/"
        ? json({ created: 1, errors: [] })
        : json(page([marie])),
    );
  });

  it("offers the import to an admin", async () => {
    signInAs("admin");
    renderPage();
    await screen.findByText("Marie Dupont");

    expect(
      screen.getByRole("button", { name: "Importer un CSV" }),
    ).toBeInTheDocument();
  });

  it("hides the import from a manager", async () => {
    signInAs("manager");
    renderPage();
    await screen.findByText("Marie Dupont");

    expect(
      screen.queryByRole("button", { name: "Importer un CSV" }),
    ).not.toBeInTheDocument();
  });

  it("opens the import dialog and refreshes the list after an import", async () => {
    signInAs("admin");
    renderPage();
    await screen.findByText("Marie Dupont");
    const before = listCalls().length;

    await userEvent.click(
      screen.getByRole("button", { name: "Importer un CSV" }),
    );
    expect(
      await screen.findByRole("heading", { name: "Importer des salariés" }),
    ).toBeInTheDocument();

    await userEvent.upload(
      screen.getByLabelText(/Fichier CSV/),
      new File(["a;b"], "salaries.csv", { type: "text/csv" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Importer" }));

    await screen.findByRole("status");
    await waitFor(() => expect(listCalls().length).toBeGreaterThan(before));
  });
});
