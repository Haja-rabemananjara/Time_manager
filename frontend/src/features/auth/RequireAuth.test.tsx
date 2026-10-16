import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";

import { fakeToken } from "@/test/fake-token";

import type { Role } from "./jwt";
import { RequireAuth } from "./RequireAuth";

function renderManagerPage(role?: Role) {
  if (role) sessionStorage.setItem("tm.access", fakeToken(role));
  render(
    <MemoryRouter initialEntries={["/manager"]}>
      <Routes>
        <Route path="/connexion" element={<p>Page de connexion</p>} />
        <Route path="/accueil" element={<p>Accueil</p>} />
        <Route
          path="/manager"
          element={
            <RequireAuth roles={["manager", "admin"]}>
              <p>Espace manager</p>
            </RequireAuth>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("RequireAuth", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it("sends a visitor without token to the login page", () => {
    renderManagerPage();
    expect(screen.getByText("Page de connexion")).toBeInTheDocument();
  });

  it("sends an employee back to the home page", () => {
    renderManagerPage("employee");
    expect(screen.getByText("Accueil")).toBeInTheDocument();
    expect(screen.queryByText("Espace manager")).not.toBeInTheDocument();
  });

  it.each<Role>(["manager", "admin"])("lets a %s in", (role) => {
    renderManagerPage(role);
    expect(screen.getByText("Espace manager")).toBeInTheDocument();
  });
});
