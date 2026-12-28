import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { entry } from "@/test/fixtures/audit";

import { AuditDetailsDialog } from "./components/AuditDetailsDialog";
import { describeDetails } from "./describe";
import { summarize } from "./summary";
import { MemoryRouter } from "react-router-dom";

const correction = (decision: string) =>
  entry({
    action: "correction_decided",
    entity_type: "CorrectionRequest",
    entity_id: "c-1",
    details: {
      decision,
      user: "u-alan",
      before_in: null,
      before_out: null,
      after_in: "2026-10-15T07:00:00+00:00",
      after_out: "2026-10-15T15:00:00+00:00",
    },
    names: { "u-alan": "Alan Turing" },
    explanation: { reason: "Badge oublié", comment: "" },
  });

describe("correction trace", () => {
  it("shows the times before and after, in Paris time", () => {
    expect(describeDetails(correction("approved"))).toEqual(
      expect.arrayContaining([
        { label: "Arrivée avant", value: "—" },
        { label: "Arrivée après", value: "15/10/2026 09:00:00" },
        { label: "Départ après", value: "15/10/2026 17:00:00" },
      ]),
    );
  });

  it("calls the times of a refused correction requested ones", () => {
    const labels = describeDetails(correction("rejected")).map((l) => l.label);

    expect(labels).toContain("Arrivée demandée");
    expect(labels).toContain("Départ demandé");
  });

  it("names the person concerned", () => {
    expect(summarize(correction("approved"))).toContain("de Alan Turing.");
  });

  it("says why", () => {
    render(
      <MemoryRouter>
        <AuditDetailsDialog entry={correction("approved")} onClose={vi.fn()} />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "Pourquoi" })).toBeVisible();
    expect(screen.getByText("Badge oublié")).toBeVisible();
  });
});
