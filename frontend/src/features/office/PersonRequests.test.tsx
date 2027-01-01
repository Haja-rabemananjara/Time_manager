import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Schedule } from "@/features/planning/types";
import { LEAVE } from "@/test/fixtures/leaves";

import { PersonRequests } from "./PersonRequests";

const requestOn = (date: string) => ({ id: date, date }) as unknown as Schedule;

describe("PersonRequests", () => {
  it("shows nothing without a waiting request", () => {
    const { container } = render(
      <PersonRequests requests={[]} leaves={[]} canDecide={false} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("lists the waiting days in order, once each, for a reader who cannot decide", () => {
    render(
      <PersonRequests
        requests={[
          requestOn("2027-01-05"),
          requestOn("2027-01-04"),
          requestOn("2027-01-05"),
        ]}
        leaves={[]}
        canDecide={false}
      />,
    );

    expect(screen.getByText("En attente d'une décision :")).toBeVisible();
    const days = screen.getAllByRole("listitem");
    expect(days).toHaveLength(2);
    expect(days[0]).toHaveTextContent("4");
    expect(days[1]).toHaveTextContent("5");
  });

  it("says which leave is waiting, without any button for who cannot decide", () => {
    render(<PersonRequests requests={[]} leaves={[LEAVE]} canDecide={false} />);

    expect(
      screen.getByRole("heading", { name: "Demandes de congé" }),
    ).toBeVisible();
    expect(screen.getByRole("listitem")).toHaveTextContent(
      "Congés payés, du 7 janvier 2099 au 9 janvier 2099",
    );
    expect(screen.queryByRole("button")).toBeNull();
  });
});
