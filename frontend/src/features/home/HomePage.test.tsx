import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import { apiFetch } from "@/lib/api-client";

import { HomePage } from "./HomePage";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

const renderPage = () =>
  render(
    <TooltipProvider>
      <HomePage />
    </TooltipProvider>,
  );

describe("HomePage", () => {
  afterEach(() => mockedFetch.mockReset());

  it("greets the user by first name", async () => {
    mockedFetch.mockResolvedValue(
      new Response(JSON.stringify({ first_name: "Lauren" }), { status: 200 }),
    );
    renderPage();
    expect(await screen.findByText(/, Lauren$/)).toBeInTheDocument();
  });

  it("shows an empty dashboard while clocking is not available", async () => {
    mockedFetch.mockResolvedValue(new Response(null, { status: 500 }));
    renderPage();
    // findBy waits inside act(), so the failed /users/me/ request settles
    // before the test ends (no "not wrapped in act" warning).
    expect(
      await screen.findByText("Vous n'avez pas encore pointé aujourd'hui"),
    ).toBeInTheDocument();
    await waitFor(() => expect(mockedFetch).toHaveBeenCalled());
    expect(
      screen.getByRole("button", { name: "Pointer mon arrivée" }),
    ).toBeDisabled();
    expect(
      screen.getByText("Vos derniers pointages apparaîtront ici."),
    ).toBeInTheDocument();
  });
});
