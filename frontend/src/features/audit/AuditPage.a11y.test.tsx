import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { checkA11y } from "@/test/axe";
import {
  entry,
  json,
  mockedFetch,
  page,
  renderPage,
  serve,
} from "@/test/fixtures/audit";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));

describe("AuditPage accessibility", () => {
  beforeAll(() => {
    // cmdk scrolls the active option into view; jsdom has no layout.
    Element.prototype.scrollIntoView ??= () => {};
  });

  beforeEach(() => {
    mockedFetch.mockReset();
  });

  it("has no axe violations (table with one entry)", async () => {
    serve(() => json(page([entry()])));
    const { container } = renderPage();
    await screen.findByRole("table", { name: "Journal d'audit" });

    expect(await checkA11y(container)).toHaveNoViolations();
  });

  it("has no axe violations (details window open)", async () => {
    serve(() => json(page([entry()])));
    renderPage();
    await userEvent.click(
      await screen.findByRole("button", { name: /^Détails de l'action/ }),
    );
    await screen.findByRole("dialog");

    expect(await checkA11y(document.body)).toHaveNoViolations();
  });

  it("has no axe violations (actor picker open)", async () => {
    serve(() => json(page([entry()])));
    renderPage();
    await screen.findByRole("table", { name: "Journal d'audit" });
    await userEvent.click(screen.getByRole("button", { name: /^Acteur/ }));
    await screen.findByRole("listbox");

    expect(await checkA11y(document.body)).toHaveNoViolations();
  });
});
