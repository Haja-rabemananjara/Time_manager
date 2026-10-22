import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";

import { ReportsPage } from "./ReportsPage";
import type { GlobalReport } from "./types";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("@/features/auth/token-storage", () => ({
  getCurrentUser: () => ({
    email: "marie.dupont@primebank.fr",
    role: "employee",
    exp: 0,
    user_id: "u1",
  }),
}));

const mockedFetch = vi.mocked(apiFetch);

const REPORT: GlobalReport = {
  target: "user:u1",
  date_from: "2026-10-01",
  date_to: "2026-10-22",
  kpis: [
    {
      key: "punctuality",
      label: "Taux de ponctualité",
      value: 94,
      unit: "%",
      trend: "up",
    },
    {
      key: "added_later",
      label: "Indicateur ajouté côté back",
      value: 3,
      unit: "j",
      trend: "flat",
    },
  ],
};

function respond(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
}

describe("ReportsPage", () => {
  beforeEach(() => {
    mockedFetch.mockReset();
  });

  it("renders one card per KPI returned by the API", async () => {
    mockedFetch.mockImplementation(() => respond(REPORT));
    render(<ReportsPage />);

    expect(
      await screen.findByRole("heading", { name: "Taux de ponctualité" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Indicateur ajouté côté back" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("article")).toHaveLength(2);
  });

  it("requests the current month for the user by default", async () => {
    mockedFetch.mockImplementation(() => respond(REPORT));
    render(<ReportsPage />);
    await screen.findAllByRole("article");

    expect(mockedFetch).toHaveBeenCalledTimes(1);
    const [path] = mockedFetch.mock.calls[0];
    expect(path).toMatch(/^\/v1\/reports\/global\/\?from=\d{4}-\d{2}-01&to=/);
    expect(path).not.toContain("target=");
  });

  it("shows an error with a retry button", async () => {
    mockedFetch
      .mockImplementationOnce(() => respond({ detail: "boom" }, 500))
      .mockImplementation(() => respond(REPORT));
    render(<ReportsPage />);

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /réessayer/i }));

    expect(
      await screen.findByRole("heading", { name: "Taux de ponctualité" }),
    ).toBeInTheDocument();
  });

  it("shows an empty state when the API sends no KPI", async () => {
    mockedFetch.mockImplementation(() => respond({ ...REPORT, kpis: [] }));
    render(<ReportsPage />);

    expect(
      await screen.findByText("Aucun indicateur disponible pour le moment."),
    ).toBeInTheDocument();
  });
});
