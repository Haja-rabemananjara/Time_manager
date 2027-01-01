import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import { queryWrapper } from "@/test/query";
import { checkA11y } from "@/test/axe";

import { TeamTrendsPanel, type TeamTrends } from "./TeamTrendsPanel";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));

const serve = (body: unknown, status = 200) =>
  vi
    .mocked(apiFetch)
    .mockResolvedValue(new Response(JSON.stringify(body), { status }));

const HIDDEN = {
  week_start: "2026-03-09",
  hidden: true,
  avg_hours: null,
  violations: null,
  gap_hours: null,
  remote_percent: null,
  alerts: [],
};

const trends = (weeks: TeamTrends["weeks"]): TeamTrends => ({
  min_people: 5,
  thresholds: { violations: 0, gap_hours: 2, remote_percent: 60 },
  weeks,
});

const WEEK = {
  week_start: "2026-03-02",
  hidden: false,
  avg_hours: 38.5,
  violations: 0,
  gap_hours: 3.5,
  remote_percent: 40,
  alerts: ["gap_hours"],
};

const show = () =>
  render(
    <TeamTrendsPanel team={{ id: "t1", name: "Support" }} to="2026-03-18" />,
    { wrapper: queryWrapper() },
  );

describe("TeamTrendsPanel", () => {
  beforeEach(() => vi.clearAllMocks());

  it("reads the twelve weeks before the current one", async () => {
    serve(trends([WEEK, HIDDEN]));
    const { container } = show();

    expect(
      await screen.findByRole("img", {
        name: "Heures par personne, semaine par semaine. Sem. 10 : 38,5 h, Sem. 11 : –.",
      }),
    ).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith(
      "/v1/reports/team/t1/trends/?from=2025-12-22&to=2026-03-18",
    );
    expect(
      screen.getByText(/1 semaine masquée : moins de 5 personnes/),
    ).toBeInTheDocument();
    expect(await checkA11y(container)).toHaveNoViolations();
  });

  it("changes the indicator and names the weeks in alert", async () => {
    serve(trends([WEEK]));
    show();
    await screen.findByRole("img");
    expect(screen.queryByText(/Seuil d'alerte/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Écart au contrat" }));

    expect(
      screen.getByRole("img", { name: /Écart au contrat.*3,5 h/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Seuil d'alerte dépassé : Sem. 10"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Télétravail" }));
    expect(screen.getByRole("img", { name: /40 %/ })).toBeInTheDocument();
  });

  it.each([[[HIDDEN]], [[]]])(
    "says when nothing can be shown",
    async (weeks) => {
      serve(trends(weeks));
      show();

      expect(await screen.findByText(/Pas assez de données/)).toHaveTextContent(
        "au moins 5 personnes ont pointé",
      );
    },
  );

  it("explains a failure", async () => {
    serve({}, 500);
    show();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Les tendances n'ont pas pu être chargées.",
    );
  });
});
