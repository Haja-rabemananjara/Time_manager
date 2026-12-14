import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { KpiHistory } from "../api";
import type { WeekTotal } from "../breakdown";
import type { Kpi } from "../types";

import { ComparisonPanel, type ViewKey } from "./ComparisonPanel";

const KPIS: Kpi[] = [
  {
    key: "punctuality",
    label: "Taux de ponctualité",
    value: 94,
    unit: "%",
    previous: 90,
    trend: "up",
  },
  {
    key: "hours_balance",
    label: "Balance heures",
    value: -2,
    unit: "h",
    previous: null,
    trend: "flat",
  },
];

const week = (hours: number): WeekTotal => ({
  weekStart: "2026-11-02",
  label: "Sem. 45",
  range: "",
  hours,
  planned: null,
  partial: false,
});

const HISTORY: KpiHistory = {
  target: "user:u1",
  date_from: "2026-01-01",
  date_to: "2026-02-28",
  months: [
    {
      month: "2026-01-01",
      date_from: "2026-01-01",
      date_to: "2026-01-31",
      has_data: false,
      kpis: [
        {
          key: "punctuality",
          label: "Taux de ponctualité",
          unit: "%",
          value: 80,
        },
      ],
    },
    {
      month: "2026-02-01",
      date_from: "2026-02-01",
      date_to: "2026-02-28",
      has_data: true,
      kpis: [
        {
          key: "punctuality",
          label: "Taux de ponctualité",
          unit: "%",
          value: 85,
        },
      ],
    },
  ],
};

function renderPanel(view: ViewKey, overrides = {}) {
  const onViewChange = vi.fn();
  render(
    <ComparisonPanel
      kpis={KPIS}
      currentLabel="Décembre 2026"
      comparedLabel="Novembre 2026"
      comparedPhrase="Novembre 2026"
      weeks={{
        current: [week(35), week(30)],
        compared: { status: "ready", weeks: [week(32)] },
      }}
      history={{ status: "ready", history: HISTORY }}
      view={view}
      onViewChange={onViewChange}
      {...overrides}
    />,
  );
  return onViewChange;
}

describe("ComparisonPanel", () => {
  it("shows each KPI over both periods with the gap", () => {
    renderPanel("kpis");

    const row = screen.getByRole("row", { name: /Taux de ponctualité/ });
    expect(row).toHaveTextContent("94 %");
    expect(row).toHaveTextContent("90 %");
    expect(row).toHaveTextContent("+4 pts");
    // No value over the compared period: a dash, and no gap.
    const balance = screen.getByRole("row", { name: /Balance heures/ });
    expect(balance).toHaveTextContent("–");
    expect(
      screen.getByRole("columnheader", { name: "Novembre 2026" }),
    ).toBeInTheDocument();
  });

  it("asks for another view", () => {
    const onViewChange = renderPanel("kpis");
    fireEvent.click(screen.getByRole("button", { name: "Par mois" }));
    expect(onViewChange).toHaveBeenCalledWith("months");
  });

  it("puts the weeks of both periods side by side", () => {
    renderPanel("weeks");
    expect(
      screen.getByRole("img", {
        name: /Sem\. 1 : 35\sh contre 32\sh, Sem\. 2 : 30\sh contre –/,
      }),
    ).toBeInTheDocument();
  });

  it("hides the weeks view without teams", () => {
    renderPanel("kpis", { weeks: undefined });
    expect(
      screen.queryByRole("button", { name: "Semaines" }),
    ).not.toBeInTheDocument();
  });

  it("draws one KPI month by month, from the first month with clocks", () => {
    renderPanel("months");
    const chart = screen.getByRole("img", {
      name: /Taux de ponctualité mois par mois/,
    });
    // January has no clock: it is left out instead of drawn as a gap.
    expect(chart.getAttribute("aria-label")).not.toMatch(/janv/);
    expect(chart.getAttribute("aria-label")).toMatch(/févr\. 26 : 85/);
    expect(
      screen.getByText("Évolution mois par mois depuis février 2026"),
    ).toBeInTheDocument();
  });

  it("says when no month has clocks yet", () => {
    renderPanel("months", {
      history: {
        status: "ready",
        history: {
          ...HISTORY,
          months: HISTORY.months.map((month) => ({
            ...month,
            has_data: false,
          })),
        },
      },
    });
    expect(
      screen.getByText("Pas encore de pointages sur cette période."),
    ).toBeInTheDocument();
    expect(screen.getByText("Évolution mois par mois")).toBeInTheDocument();
  });

  it("says when the data cannot be loaded", () => {
    renderPanel("months", { history: { status: "error" } });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Ces données n'ont pas pu être chargées.",
    );
  });

  it("waits while the data loads", () => {
    renderPanel("weeks", {
      weeks: { current: [], compared: { status: "loading" } },
    });
    expect(document.querySelector("[aria-busy='true']")).not.toBeNull();
  });
});
