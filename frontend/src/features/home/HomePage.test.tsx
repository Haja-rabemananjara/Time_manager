import { render, screen } from "@testing-library/react";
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

  it("shows an empty dashboard while clocking is not available", () => {
    mockedFetch.mockResolvedValue(new Response(null, { status: 500 }));
    renderPage();
    expect(
      screen.getByText("Vous n'avez pas encore pointé aujourd'hui"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Pointer mon arrivée" }),
    ).toBeDisabled();
    expect(
      screen.getByText("Vos derniers pointages apparaîtront ici."),
    ).toBeInTheDocument();
  });
});
