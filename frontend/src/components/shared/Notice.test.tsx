import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { checkA11y } from "@/test/axe";

import { Notice } from "./Notice";

describe("Notice", () => {
  it("is read in place as a note, with its title and text", () => {
    render(
      <Notice tone="warning" title="À savoir">
        Le rôle change ce que la personne peut faire.
      </Notice>,
    );
    const note = screen.getByRole("note");
    expect(note).toHaveTextContent("À savoir");
    expect(note).toHaveTextContent(
      "Le rôle change ce que la personne peut faire.",
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("marks what cannot be undone in red", () => {
    render(
      <Notice tone="danger" title="Action définitive">
        Rien ne pourra être récupéré.
      </Notice>,
    );
    expect(screen.getByRole("note")).toHaveClass("bg-danger-soft");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <Notice tone="warning" title="À savoir">
        Texte
      </Notice>,
    );
    expect(await checkA11y(container)).toHaveNoViolations();
  });
});
