import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { RecentHistory } from "./RecentHistory";

// Wednesday 14 October 2026, noon in Paris (UTC+2), whatever the machine's zone.
const now = new Date("2026-10-14T12:00:00+02:00");
const at = (day: number, hour: number) =>
  `2026-10-${day}T${String(hour).padStart(2, "0")}:00:00+02:00`;

describe("RecentHistory", () => {
  it("says when there is nothing to show", () => {
    render(<RecentHistory events={[]} now={now} />);
    expect(
      screen.getByText("Vos derniers pointages apparaîtront ici."),
    ).toBeInTheDocument();
  });

  it("names today, yesterday and the older days", () => {
    render(
      <RecentHistory
        events={[
          { type: "in", at: at(14, 9) },
          { type: "out", at: at(13, 17) },
          { type: "in", at: at(12, 9) },
        ]}
        now={now}
      />,
    );
    expect(screen.getAllByText("Arrivée")).toHaveLength(2);
    expect(screen.getByText("Départ")).toBeInTheDocument();
    expect(screen.getByText("Aujourd'hui")).toBeInTheDocument();
    expect(screen.getByText("Hier")).toBeInTheDocument();
    expect(screen.getByText("lundi")).toBeInTheDocument();
  });
});
