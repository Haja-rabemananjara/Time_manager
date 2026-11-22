import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Alert } from "../api";

import { AttentionList } from "./AttentionList";

const alert = (title: string, name: string): Alert => ({
  kind: "no_clock",
  severity: "danger",
  user: {
    id: name,
    email: `${name}@pb.fr`,
    first_name: name,
    last_name: "",
    role: "employee",
    is_active: true,
  },
  title,
  detail: `${name} n'a aucune heure enregistrée sur la période.`,
  period_start: "2026-10-12",
  period_end: "2026-10-18",
  measured: null,
  limit: null,
});

describe("AttentionList", () => {
  it("says so when there is nothing to report", () => {
    render(<AttentionList alerts={[]} />);
    expect(
      screen.getByText("Rien à signaler sur cette période."),
    ).toBeInTheDocument();
  });

  it("writes a shared title once and counts the people under it", () => {
    render(
      <AttentionList
        alerts={[
          alert("Aucun pointage", "Lucas"),
          alert("Aucun pointage", "Inès"),
          alert("Retour d'absence", "Sarah"),
        ]}
      />,
    );

    expect(screen.getAllByText("Aucun pointage")).toHaveLength(1);
    expect(screen.getByText("2 personnes")).toBeInTheDocument();
    expect(screen.getByText(/^Lucas n'a aucune heure/)).toBeInTheDocument();
    expect(screen.getByText(/^Inès n'a aucune heure/)).toBeInTheDocument();
    expect(screen.getByText("Retour d'absence")).toBeInTheDocument();
  });

  it("counts nobody when a title appears once", () => {
    render(<AttentionList alerts={[alert("Retour d'absence", "Sarah")]} />);
    expect(screen.getByText("Retour d'absence")).toBeInTheDocument();
    expect(screen.queryByText(/personnes/)).toBeNull();
  });
});
