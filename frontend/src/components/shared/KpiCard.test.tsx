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

  it("shows a placeholder when there is not enough data", () => {
    render(
      <KpiCard label="Balance heures" value={null} unit="h" trend="flat" />,
    );

    expect(screen.getByText("Pas assez de données")).toBeInTheDocument();
    expect(screen.getByText(/stable/i)).toBeInTheDocument();
  });
});
