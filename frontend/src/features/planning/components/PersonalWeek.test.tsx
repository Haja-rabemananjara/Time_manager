import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { slot } from "@/test/fixtures/planning";

import { weekDays } from "../week";
import { PersonalWeek } from "./PersonalWeek";

const viewer = { id: "u2", role: "employee" as const };

describe("PersonalWeek", () => {
  it("marks a public holiday and dims what is planned on it", () => {
    render(
      <PersonalWeek
        days={weekDays("2026-12-28")}
        today="2027-01-02"
        slots={[
          { ...slot, id: "thu", date: "2026-12-31" },
          { ...slot, id: "fri", date: "2027-01-01" },
        ]}
        absences={[]}
        viewer={viewer}
      />,
    );

    const days = screen.getAllByRole("listitem");
    const friday = days[4];
    expect(
      within(friday).getByText("Férié · Jour de l'an"),
    ).toBeInTheDocument();
    expect(
      within(friday).getByTitle("Jour férié : ces heures ne sont pas dues."),
    ).toBeInTheDocument();
    expect(within(days[3]).queryByText(/Férié/)).not.toBeInTheDocument();
    // The weekend keeps its usual text, and a holiday does not add it.
    expect(within(days[6]).getByText("Rien de prévu")).toBeInTheDocument();
    expect(within(friday).queryByText("Rien de prévu")).not.toBeInTheDocument();
  });
});
