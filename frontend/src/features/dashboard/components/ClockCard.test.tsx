import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { formatTime } from "@/lib/day";

import { formatMinutes } from "../format";

import { ClockCard } from "./ClockCard";

const CLOCK_IN = "2026-10-17T06:00:00Z";

function setup(props: Partial<ComponentProps<typeof ClockCard>> = {}) {
  const onClockIn = vi.fn();
  const onClockOut = vi.fn();
  render(
    <MemoryRouter>
      <TooltipProvider>
        <ClockCard
          now={new Date(CLOCK_IN)}
          clockedInAt={null}
          todayMinutes={0}
          sessionMode={null}
          pending={false}
          onClockIn={onClockIn}
          onClockOut={onClockOut}
          {...props}
        />
      </TooltipProvider>
    </MemoryRouter>,
  );
  return { onClockIn, onClockOut };
}

describe("ClockCard", () => {
  it("leads to the kiosk code page, arrival or departure", () => {
    setup();
    expect(
      screen.getByRole("link", { name: "Pointer avec le code de la borne" }),
    ).toHaveAttribute("href", "/scan");
  });

  it("hors-service : message de rappel + clic arrivée (mode office par défaut)", () => {
    const { onClockIn } = setup();
    expect(screen.getByText("Aucun pointage en cours")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /pointer mon arrivée/i }),
    );
    expect(onClockIn).toHaveBeenCalledWith("office");
  });

  it("en-service : durée écoulée, mode Bureau, clic départ", () => {
    const { onClockOut } = setup({
      clockedInAt: CLOCK_IN,
      now: new Date("2026-10-17T07:15:00Z"),
      sessionMode: "office",
    });

    const line = screen.getByText(/En service depuis/);
    expect(line.textContent).toContain(formatTime(CLOCK_IN));
    expect(line.textContent).toContain(formatMinutes(75));
    expect(screen.getByText("Bureau")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /pointer mon départ/i }),
    );
    expect(onClockOut).toHaveBeenCalledTimes(1);
  });

  it("affiche le mode Télétravail", () => {
    setup({
      clockedInAt: CLOCK_IN,
      now: new Date(CLOCK_IN),
      sessionMode: "remote",
    });
    expect(screen.getByText("Télétravail")).toBeInTheDocument();
  });

  it("pending : bouton désactivé, aucun appel au clic", () => {
    const { onClockOut } = setup({
      clockedInAt: CLOCK_IN,
      now: new Date(CLOCK_IN),
      pending: true,
    });
    const button = screen.getByRole("button", { name: /pointer mon départ/i });
    expect(button).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(button);
    expect(onClockOut).not.toHaveBeenCalled();
  });

  it("Aujourd'hui = total du jour + session en cours", () => {
    setup({
      clockedInAt: CLOCK_IN,
      now: new Date("2026-10-17T07:00:00Z"),
      todayMinutes: 120,
    });
    expect(screen.getByText(formatMinutes(180))).toBeInTheDocument();
  });

  it("indisponible : bouton désactivé même sans pointage en cours", () => {
    const { onClockIn } = setup({ clockedInAt: null, unavailable: true });
    const button = screen.getByRole("button", { name: /pointer mon arrivée/i });
    expect(button).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(button);
    expect(onClockIn).not.toHaveBeenCalled();
  });
});
