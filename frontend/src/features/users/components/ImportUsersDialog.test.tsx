import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import { checkA11y } from "@/test/axe";

import { ImportUsersDialog } from "./ImportUsersDialog";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

const csv = () => new File(["a;b"], "salaries.csv", { type: "text/csv" });

function setup() {
  const onOpenChange = vi.fn();
  const onImported = vi.fn();
  render(
    <ImportUsersDialog
      open
      onOpenChange={onOpenChange}
      onImported={onImported}
    />,
  );
  return { onOpenChange, onImported };
}

async function importFile(file = csv()) {
  await userEvent.upload(screen.getByLabelText(/Fichier CSV/), file);
  await userEvent.click(screen.getByRole("button", { name: "Importer" }));
}

describe("ImportUsersDialog", () => {
  afterEach(() => mockedFetch.mockReset());

  it("cannot import before a file is chosen", () => {
    setup();
    expect(screen.getByRole("button", { name: "Importer" })).toBeDisabled();
  });

  it("offers a template to download", () => {
    setup();
    const link = screen.getByRole("link", { name: /Télécharger un modèle/ });
    expect(link).toHaveAttribute("download", "modele-import-salaries.csv");
  });

  it("shows the summary and the line by line errors", async () => {
    mockedFetch.mockResolvedValue(
      json({
        created: 1,
        errors: [
          { line: 3, field: "email", message: "Saisissez une adresse valide." },
          {
            line: 4,
            field: null,
            message: "Trop de colonnes sur cette ligne.",
          },
          { line: 5, field: "custom", message: "Autre problème." },
        ],
      }),
    );
    const { onImported } = setup();
    await importFile();

    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("1 compte créé");
    expect(status).toHaveTextContent("3 lignes à corriger");
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(
      screen.getByText("Saisissez une adresse valide."),
    ).toBeInTheDocument();
    expect(screen.getByText("E-mail")).toBeInTheDocument();
    expect(screen.getByText("Ligne entière")).toBeInTheDocument();
    expect(screen.getByText("custom")).toBeInTheDocument();
    expect(onImported).toHaveBeenCalledOnce();
  });

  it("uses the singular for one line to fix", async () => {
    mockedFetch.mockResolvedValue(
      json({
        created: 0,
        errors: [{ line: 2, field: "email", message: "Existe déjà." }],
      }),
    );
    const { onImported } = setup();
    await importFile();

    expect(await screen.findByRole("status")).toHaveTextContent(
      "0 compte créé, 1 ligne à corriger.",
    );
    expect(onImported).not.toHaveBeenCalled();
  });

  it("reports a clean import without a table", async () => {
    mockedFetch.mockResolvedValue(json({ created: 2, errors: [] }));
    setup();
    await importFile();

    expect(await screen.findByRole("status")).toHaveTextContent(
      "2 comptes créés. Aucune erreur.",
    );
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("refuses a file over 1 MB without sending it", async () => {
    setup();
    const big = new File([new Uint8Array(1024 * 1024 + 1)], "big.csv", {
      type: "text/csv",
    });
    await userEvent.upload(screen.getByLabelText(/Fichier CSV/), big);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Le fichier dépasse 1 Mo.",
    );
    expect(screen.getByRole("button", { name: "Importer" })).toBeDisabled();
    expect(mockedFetch).not.toHaveBeenCalled();
  });

  it("shows why a whole file was refused", async () => {
    mockedFetch.mockResolvedValue(
      json({ error: { message: "Colonnes non autorisées : role." } }, 400),
    );
    const { onImported } = setup();
    await importFile();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Colonnes non autorisées : role.",
    );
    expect(onImported).not.toHaveBeenCalled();
  });

  it("explains any other failure", async () => {
    mockedFetch.mockRejectedValue(new Error("network"));
    setup();
    await importFile();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Le serveur n'a pas pu traiter l'import. Réessayez.",
    );
  });

  it("clears the previous result when another file is picked", async () => {
    mockedFetch.mockResolvedValue(json({ created: 1, errors: [] }));
    setup();
    await importFile();
    await screen.findByRole("status");

    await userEvent.upload(screen.getByLabelText(/Fichier CSV/), csv());
    await waitFor(() =>
      expect(screen.queryByRole("status")).not.toBeInTheDocument(),
    );
  });

  it("closes on the close button", async () => {
    const { onOpenChange } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Fermer" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("has no axe violations with a report on screen", async () => {
    mockedFetch.mockResolvedValue(
      json({
        created: 1,
        errors: [{ line: 3, field: "email", message: "Adresse invalide." }],
      }),
    );
    setup();
    await importFile();
    await screen.findByRole("table");

    expect(await checkA11y(document.body)).toHaveNoViolations();
  });
});
