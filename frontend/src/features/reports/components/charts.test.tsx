import { render, screen } from "@testing-library/react";
import { cloneElement, type ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";

import { AbsenceReasons } from "./AbsenceReasons";
import { ArrivalsChart } from "./ArrivalsChart";
import { OvertimeLeaders } from "./OvertimeLeaders";
import { SitePresenceHeatmap } from "./SitePresenceHeatmap";
import { TeamCompletionChart } from "./TeamCompletionChart";
import { TimeSplitChart } from "./TimeSplitChart";
import { WeeklyHoursChart } from "./WeeklyHoursChart";

// jsdom has no layout: give the charts a real size so that they draw.
vi.mock("recharts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("recharts")>()),
  ResponsiveContainer: ({ children }: { children: ReactElement }) =>
    cloneElement(children as ReactElement<{ width: number; height: number }>, {
      width: 500,
      height: 300,
    }),
}));

describe("ArrivalsChart", () => {
  it("says when there is no arrival", () => {
    render(
      <ArrivalsChart
        report={{ tolerance: 5, total: 0, late: 0, buckets: [] }}
      />,
    );
    expect(
      screen.getByText("Aucun jour planifié et pointé sur la période."),
    ).toBeInTheDocument();
  });

  it("gives the share of arrivals on time and late", () => {
    render(
      <ArrivalsChart
        report={{
          tolerance: 5,
          total: 4,
          late: 1,
          buckets: [
            { offset: -5, count: 1 },
            { offset: 0, count: 2 },
            { offset: 10, count: 1 },
          ],
        }}
      />,
    );
    expect(screen.getByText("À l'heure 75 %")).toBeInTheDocument();
    expect(screen.getByText("Après +5 min 25 %")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: /75 % à l'heure, 25 % après/ }),
    ).toBeInTheDocument();
  });
});

describe("TeamCompletionChart", () => {
  it("says when no team has a contract", () => {
    render(
      <TeamCompletionChart
        teams={[{ id: "t1", name: "Support", ratio: null }]}
      />,
    );
    expect(
      screen.getByText("Aucun contrat pour calculer le taux de réalisation."),
    ).toBeInTheDocument();
  });

  it("gives the completion of each direction", () => {
    render(
      <TeamCompletionChart
        teams={[
          { id: "t1", name: "Support", ratio: 0.96 },
          { id: "t2", name: "Finance", ratio: null },
        ]}
      />,
    );
    expect(
      screen.getByRole("img", {
        name: "Taux de réalisation par direction : Support 96 %",
      }),
    ).toBeInTheDocument();
  });
});

describe("TimeSplitChart", () => {
  it("says when nothing is planned", () => {
    render(<TimeSplitChart split={null} />);
    expect(
      screen.getByText("Aucun créneau planifié sur la période."),
    ).toBeInTheDocument();
  });

  it("gives the three shares of the time", () => {
    render(
      <TimeSplitChart split={{ onSite: 0.6, remote: 0.3, absent: 0.1 }} />,
    );
    expect(
      screen.getByRole("img", {
        name: "Répartition du temps : Sur site 60 %, Télétravail 30 %, Absences 10 %",
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("60 %")).toHaveLength(2);
  });
});

describe("AbsenceReasons", () => {
  it("says when nobody was absent", () => {
    render(<AbsenceReasons reasons={[]} />);
    expect(
      screen.getByText("Aucune absence sur la période."),
    ).toBeInTheDocument();
  });

  it("names each reason, or falls back on a generic label", () => {
    render(
      <AbsenceReasons
        reasons={[
          { type: "paid_leave", days: 6, share: 0.75 },
          { type: "unknown", days: 2, share: 0.25 },
        ]}
      />,
    );
    expect(screen.getByText("Congés payés")).toBeInTheDocument();
    expect(screen.getByText("Absence")).toBeInTheDocument();
    expect(screen.getByText("6 j")).toBeInTheDocument();
    expect(
      screen.getByRole("img", {
        name: "Répartition des absences : Congés payés 75 %, Absence 25 %",
      }),
    ).toBeInTheDocument();
  });
});

describe("SitePresenceHeatmap", () => {
  it("says when nothing is planned", () => {
    render(
      <SitePresenceHeatmap
        teams={[
          {
            id: "t1",
            name: "Support",
            days: [null, null, null, null, null],
          },
        ]}
      />,
    );
    expect(
      screen.getByText("Aucun créneau planifié sur la période."),
    ).toBeInTheDocument();
  });

  it("shows the share of each day, and a dash without planning", () => {
    render(
      <SitePresenceHeatmap
        teams={[{ id: "t1", name: "Support", days: [0.8, 0.2, null, 1, 0] }]}
      />,
    );
    expect(screen.getByRole("rowheader")).toHaveTextContent("Support");
    expect(screen.getByText("80 %")).toBeInTheDocument();
    expect(screen.getByText("20 %")).toBeInTheDocument();
    expect(screen.getByText("–")).toBeInTheDocument();
  });
});

describe("OvertimeLeaders", () => {
  it("says when nobody did overtime", () => {
    render(<OvertimeLeaders people={[]} />);
    expect(
      screen.getByText("Aucune heure supplémentaire sur la période."),
    ).toBeInTheDocument();
  });

  it("compares each person to the one with the most hours", () => {
    render(
      <OvertimeLeaders
        people={[
          { id: "u1", name: "Marie Dupont", hours: 8 },
          { id: "u2", name: "Paul Martin", hours: 2.5 },
        ]}
      />,
    );
    expect(screen.getByText("+8 h")).toBeInTheDocument();
    expect(screen.getByText("+2 h 30")).toBeInTheDocument();
    const paul = screen.getByRole("progressbar", {
      name: "Heures supplémentaires de Paul Martin",
    });
    expect(paul).toHaveAttribute("aria-valuenow", "2.5");
    expect(paul).toHaveAttribute("aria-valuemax", "8");
  });
});

describe("WeeklyHoursChart", () => {
  const week = {
    weekStart: "2026-10-05",
    label: "Semaine 41",
    range: "5 au 9 oct.",
    hours: 28,
    planned: 35,
    partial: false,
  };

  it("says when nobody worked", () => {
    render(<WeeklyHoursChart weeks={[]} />);
    expect(
      screen.getByText("Aucune heure travaillée sur cette période."),
    ).toBeInTheDocument();
  });

  it("shows the last full week against the planned hours", () => {
    render(
      <WeeklyHoursChart
        weeks={[
          week,
          { ...week, label: "Semaine 42", hours: 7, partial: true },
        ]}
      />,
    );
    expect(screen.getByText("28 h")).toBeInTheDocument();
    expect(screen.getByText("semaine 41 · 80 % du prévu")).toBeInTheDocument();
    expect(screen.getByText("Prévu")).toBeInTheDocument();
    expect(screen.getByText(/semaines coupées/)).toBeInTheDocument();
  });

  it("works without any contract", () => {
    render(<WeeklyHoursChart weeks={[{ ...week, planned: null }]} />);
    expect(screen.getByText("semaine 41")).toBeInTheDocument();
    expect(screen.queryByText("Prévu")).not.toBeInTheDocument();
    expect(
      screen.getByRole("img", {
        name: "Heures travaillées par semaine, en heures. Semaine 41 (5 au 9 oct.) : 28 h.",
      }),
    ).toBeInTheDocument();
  });
});
