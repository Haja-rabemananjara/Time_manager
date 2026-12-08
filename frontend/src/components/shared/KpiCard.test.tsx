import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { KpiCard } from "./KpiCard";

describe("KpiCard", () => {
  it("shows the label, the formatted value and the trend", () => {
    render(
      <KpiCard label="Taux de ponctualité" value={94.5} unit="%" trend="up" />,
    );

    expect(
      screen.getByRole("heading", { name: "Taux de ponctualité" }),
    ).toBeInTheDocument();
    expect(screen.getByText("94,5 %")).toBeInTheDocument();
    expect(screen.getByText(/en hausse/i)).toBeInTheDocument();
  });

  it("keeps the sign of negative values", () => {
    render(
      <KpiCard label="Balance heures" value={-2.4} unit="h" trend="down" />,
    );

    expect(screen.getByText("-2,4 h")).toBeInTheDocument();
    expect(screen.getByText(/en baisse/i)).toBeInTheDocument();
  });

  it("shows a placeholder, not 0, when there is not enough data", () => {
    render(
      <KpiCard label="Balance heures" value={null} unit="h" trend="flat" />,
    );

    expect(screen.getByText("Pas assez de données")).toBeInTheDocument();
    expect(screen.queryByText(/^0/)).not.toBeInTheDocument();
    expect(screen.getByText(/stable/i)).toBeInTheDocument();
  });

  it("words a rise as favorable by default", () => {
    render(<KpiCard label="X" value={1} unit="%" trend="up" />);
    expect(screen.getByText(/\(favorable\)/)).toBeInTheDocument();
  });

  it("words a rise as unfavorable when lower is better", () => {
    render(
      <KpiCard
        label="X"
        value={1}
        unit="%"
        trend="up"
        higherIsBetter={false}
      />,
    );
    expect(screen.getByText(/\(défavorable\)/)).toBeInTheDocument();
  });

  it("gives no verdict for a flat trend", () => {
    render(<KpiCard label="X" value={1} unit="%" trend="flat" />);
    expect(screen.queryByText(/favorable/)).not.toBeInTheDocument();
  });

  it("spells out the status and shows the description", () => {
    render(
      <KpiCard
        label="X"
        value={80}
        unit="%"
        trend="flat"
        status="critical"
        description="Une aide"
      />,
    );
    expect(screen.getByText("Critique")).toBeInTheDocument();
    expect(screen.getByText("Une aide")).toBeInTheDocument();
  });

  it("shows the value it is compared with and words the trend after it", () => {
    render(
      <KpiCard
        label="X"
        value={94}
        unit="%"
        trend="up"
        comparison={{
          short: "Même période N-1",
          long: "la même période l'an dernier",
          value: 90,
        }}
      />,
    );

    expect(screen.getByText("Même période N-1 : 90 %")).toBeInTheDocument();
    expect(
      screen.getByText(/par rapport à la même période l'an dernier/),
    ).toBeInTheDocument();
  });

  it("says when the compared period has no data", () => {
    render(
      <KpiCard
        label="X"
        value={94}
        unit="%"
        trend="flat"
        comparison={{ short: "Période précédente", long: "", value: null }}
      />,
    );

    expect(
      screen.getByText("Période précédente : pas de données"),
    ).toBeInTheDocument();
  });
});
