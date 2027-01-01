import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import { queryWrapper } from "@/test/query";

import { TeamComparisonPanel } from "./TeamComparisonPanel";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));

const serve = (body: unknown, status = 200) =>
  vi
    .mocked(apiFetch)
    .mockResolvedValue(new Response(JSON.stringify(body), { status }));

const report = (remoteLimit: number | null) => ({
  thresholds: { violations: 0, gap_hours: 2, remote_percent: remoteLimit },
  teams: [
    {
      team: { id: "a", name: "Support" },
      members: 4,
      violations: 3,
      gap_hours: 5.5,
      remote_percent: 80,
      onsite_percent: 12.5,
      alerts: ["violations", "gap_hours", "remote_percent"],
    },
    {
      team: { id: "b", name: "Vide" },
      members: 0,
      violations: 0,
      gap_hours: null,
      remote_percent: null,
      onsite_percent: null,
      alerts: [],
    },
  ],
});

const show = () =>
  render(<TeamComparisonPanel from="2026-03-02" to="2026-03-06" />, {
    wrapper: queryWrapper(),
  });

describe("TeamComparisonPanel", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lists every team with its figures and marks the alerts in words", async () => {
    serve(report(60));
    show();

    const support = await screen.findByRole("row", { name: /Support/ });

    expect(support).toHaveTextContent("3 (alerte)");
    expect(support).toHaveTextContent("+5,5 h (alerte)");
    expect(support).toHaveTextContent("80 % (alerte)");
    expect(support).toHaveTextContent("12,5 %");
    expect(
      screen.getByRole("columnheader", { name: "Confirmé en borne" }),
    ).toBeVisible();
    expect(screen.getByText(/masquée sous 5 personnes/)).toBeVisible();
    expect(screen.getByRole("row", { name: /Vide/ })).not.toHaveTextContent(
      "alerte",
    );
    expect(screen.getByText(/télétravail au-dessus de 60 %/)).toBeVisible();
    expect(apiFetch).toHaveBeenCalledWith(
      "/v1/reports/teams-comparison/?from=2026-03-02&to=2026-03-06",
    );
  });

  it("gives the gap allowed over the period", async () => {
    const month = report(60);
    month.thresholds.gap_hours = 8.3;
    serve(month);
    show();

    expect(await screen.findByText(/Alerte si/)).toHaveTextContent(
      "écart au contrat de plus de 8,3 h sur la période",
    );
  });

  it("says nothing about remote work without a limit", async () => {
    serve(report(null));
    show();

    expect(await screen.findByText(/Alerte si/)).not.toHaveTextContent(
      "télétravail",
    );
  });

  it("explains a failure", async () => {
    serve({}, 500);
    show();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "La comparaison n'a pas pu être chargée.",
    );
  });
});
