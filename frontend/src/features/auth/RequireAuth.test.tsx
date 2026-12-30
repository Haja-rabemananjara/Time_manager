import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";

import { fakeToken } from "@/test/fake-token";

import type { Role } from "./jwt";
import { RequireAuth } from "./RequireAuth";

function LoginStub() {
  const state = useLocation().state as { from?: string } | null;
  return <p>Page de connexion, retour vers {state?.from}</p>;
}

function renderManagerPage(role?: Role, entry = "/manager") {
  if (role) sessionStorage.setItem("tm.access", fakeToken(role));
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/connexion" element={<LoginStub />} />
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
    expect(screen.getByText(/Page de connexion/)).toBeInTheDocument();
  });

  it("remembers the page asked for, query included", () => {
    renderManagerPage(undefined, "/manager?c=482193");
    expect(
      screen.getByText("Page de connexion, retour vers /manager?c=482193"),
    ).toBeInTheDocument();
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
