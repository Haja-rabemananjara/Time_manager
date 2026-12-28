import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import { checkA11y } from "@/test/axe";

import { TimesheetPanel } from "./TimesheetPanel";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

const PEOPLE = [
  { id: "u1", name: "Léa Martin" },
  { id: "u2", name: "Omar Haddad" },
  // The same person, in a second team.
  { id: "u1", name: "Léa Martin" },
];

const button = () =>
  screen.getByRole("button", { name: "Télécharger le relevé" });

async function choose(list: string, option: string) {
  await userEvent.click(screen.getByRole("combobox", { name: list }));
  await userEvent.click(await screen.findByRole("option", { name: option }));
}

describe("TimesheetPanel", () => {
  const saved: string[] = [];

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    vi.setSystemTime(new Date(2026, 0, 15, 10));
    // jsdom misses what the Radix select listens to.
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.scrollIntoView = () => {};
    vi.stubGlobal("URL", {
      createObjectURL: () => "blob:timesheet",
      revokeObjectURL: vi.fn(),
    });
    saved.length = 0;
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push(this.download);
    });
    mockedFetch.mockImplementation(async () => new Response("pdf"));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    mockedFetch.mockReset();
  });

  it("downloads the viewer's own statement of the last finished month", async () => {
    const { container } = render(<TimesheetPanel />);
    expect(screen.getByRole("combobox", { name: "Mois" })).toHaveTextContent(
      "décembre 2025",
    );
    expect(await checkA11y(container)).toHaveNoViolations();
    await userEvent.click(button());
    await waitFor(() => expect(saved).toEqual(["releve-heures-2025-12.pdf"]));
    expect(mockedFetch).toHaveBeenCalledWith(
      "/v1/reports/timesheet/?month=2025-12",
    );
  });

  it("offers twelve finished months, never the current one", async () => {
    render(<TimesheetPanel />);
    await userEvent.click(screen.getByRole("combobox", { name: "Mois" }));
    const options = screen.getAllByRole("option").map((o) => o.textContent);
    expect(options).toHaveLength(12);
    expect(options[0]).toBe("décembre 2025");
    expect(options[11]).toBe("janvier 2025");
  });

  it("asks a manager for the person first", async () => {
    render(<TimesheetPanel people={PEOPLE} />);
    expect(button()).toBeDisabled();
    await userEvent.click(
      screen.getByRole("combobox", { name: "Collaborateur" }),
    );
    expect(screen.getAllByRole("option")).toHaveLength(2);
    await userEvent.click(screen.getByRole("option", { name: "Léa Martin" }));
    await choose("Mois", "novembre 2025");
    await userEvent.click(button());
    await waitFor(() =>
      expect(mockedFetch).toHaveBeenCalledWith(
        "/v1/reports/timesheet/?month=2025-11&user=u1",
      ),
    );
  });

  it("says when the download fails, then forgets it on success", async () => {
    mockedFetch.mockResolvedValueOnce(new Response("", { status: 500 }));
    render(<TimesheetPanel />);
    await userEvent.click(button());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Le relevé n'a pas pu être téléchargé. Réessayez.",
    );
    expect(saved).toEqual([]);
    await userEvent.click(button());
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
