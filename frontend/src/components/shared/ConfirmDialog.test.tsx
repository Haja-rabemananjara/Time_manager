import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ConfirmDialog } from "./ConfirmDialog";

function renderDialog(props: { destructive?: boolean; isPending?: boolean }) {
  const onOpenChange = vi.fn();
  const onConfirm = vi.fn();
  render(
    <ConfirmDialog
      open
      onOpenChange={onOpenChange}
      title="Désactiver ce compte ?"
      description="Cette personne ne pourra plus se connecter."
      confirmLabel="Désactiver"
      onConfirm={onConfirm}
      {...props}
    />,
  );
  return { onOpenChange, onConfirm };
}

describe("ConfirmDialog", () => {
  it("shows the question and confirms the action", async () => {
    const { onConfirm } = renderDialog({});
    expect(screen.getByText("Désactiver ce compte ?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Désactiver" }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it("closes without confirming on cancel", async () => {
    const { onOpenChange, onConfirm } = renderDialog({});
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("blocks the button while the action runs", () => {
    renderDialog({ isPending: true });
    expect(screen.getByRole("button", { name: "Un instant…" })).toBeDisabled();
  });

  it("marks a destructive action in red", () => {
    renderDialog({ destructive: true });
    expect(screen.getByRole("button", { name: "Désactiver" })).toHaveClass(
      "bg-danger",
    );
  });
});
