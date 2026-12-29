import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { DEFAULT_FILTERS, type PresenceFilters as Filters } from "./model";
import { PresenceFilters } from "./PresenceFilters";

const managers = ["Ada Lovelace", "Alan Turing"];

function renderFilters(overrides: Partial<Filters> = {}) {
  const filters: Filters = { ...DEFAULT_FILTERS, ...overrides };
  const onChange = vi.fn();
  render(
    <PresenceFilters
      filters={filters}
      managers={managers}
      onChange={onChange}
    />,
  );
  return { onChange };
}

describe("PresenceFilters", () => {
  it("exposes an accessible label for every control", () => {
    renderFilters();

    expect(
      screen.getByRole("searchbox", { name: "Rechercher un employé" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("combobox", { name: "Département" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("combobox", { name: "Manager" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("combobox", { name: "Statut" }),
    ).toBeInTheDocument();
  });

  it("lists every department with its French label after the 'all' option", () => {
    renderFilters();

    const pole = screen.getByRole("combobox", { name: "Département" });
    const labels = Array.from(pole.querySelectorAll("option")).map(
      (option) => option.textContent,
    );

    expect(labels).toEqual([
      "Tous les départements",
      "IT",
      "Finance",
      "Ressources humaines",
      "Opérations",
      "Service client",
    ]);
  });

  it("lists the managers received as props after the 'all' option", () => {
    renderFilters();

    const manager = screen.getByRole("combobox", { name: "Manager" });
    const labels = Array.from(manager.querySelectorAll("option")).map(
      (option) => option.textContent,
    );

    expect(labels).toEqual(["Tous les managers", ...managers]);
  });

  it("reflects the current filter values in the controls", () => {
    renderFilters({
      query: "ada",
      pole: "finance",
      manager: "Alan Turing",
      status: "remote",
    });

    expect(screen.getByRole("searchbox")).toHaveValue("ada");
    expect(screen.getByRole("combobox", { name: "Département" })).toHaveValue(
      "finance",
    );
    expect(screen.getByRole("combobox", { name: "Manager" })).toHaveValue(
      "Alan Turing",
    );
    expect(screen.getByRole("combobox", { name: "Statut" })).toHaveValue(
      "remote",
    );
  });

  it("emits the typed search text merged into the other filters", async () => {
    const user = userEvent.setup();
    const { onChange } = renderFilters({ pole: "it" });

    await user.type(screen.getByRole("searchbox"), "g");

    expect(onChange).toHaveBeenCalledWith({
      ...DEFAULT_FILTERS,
      pole: "it",
      query: "g",
    });
  });

  it("emits the selected department as a Pole value", async () => {
    const user = userEvent.setup();
    const { onChange } = renderFilters();

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Département" }),
      "hr",
    );

    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_FILTERS, pole: "hr" });
  });

  it("emits the selected manager name", async () => {
    const user = userEvent.setup();
    const { onChange } = renderFilters({ query: "tu" });

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Manager" }),
      "Alan Turing",
    );

    expect(onChange).toHaveBeenCalledWith({
      ...DEFAULT_FILTERS,
      query: "tu",
      manager: "Alan Turing",
    });
  });

  it("emits the selected status", async () => {
    const user = userEvent.setup();
    const { onChange } = renderFilters();

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Statut" }),
      "leave",
    );

    expect(onChange).toHaveBeenCalledWith({
      ...DEFAULT_FILTERS,
      status: "leave",
    });
  });

  it("emits the 'all' sentinel when a filter is reset", async () => {
    const user = userEvent.setup();
    const { onChange } = renderFilters({ manager: "Ada Lovelace" });

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Manager" }),
      "all",
    );

    expect(onChange).toHaveBeenCalledWith({
      ...DEFAULT_FILTERS,
      manager: "all",
    });
  });
});
