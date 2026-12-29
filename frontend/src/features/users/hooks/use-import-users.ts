import { useState } from "react";

import { apiFetch } from "@/lib/api-client";

import type { ImportReport } from "../types";

/** Error whose message can be shown to the person as it is. */
export class ImportFileError extends Error {}

type ErrorBody = {
  error?: { message?: unknown };
  file?: unknown;
};

function messageFrom(body: ErrorBody): string | null {
  const detail =
    body.error?.message ??
    (Array.isArray(body.file) ? body.file[0] : body.file);
  return typeof detail === "string" && detail ? detail : null;
}

/** POST /api/v1/users/import/ with a CSV file (admins only). */
export function useImportUsers() {
  const [isPending, setIsPending] = useState(false);

  async function importUsers(file: File): Promise<ImportReport> {
    setIsPending(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const response = await apiFetch("/v1/users/import/", {
        method: "POST",
        body,
      });
      if (response.ok) return (await response.json()) as ImportReport;

      const data = (await response.json().catch(() => ({}))) as ErrorBody;
      if (response.status === 403) {
        throw new ImportFileError(
          "Seul un administrateur peut importer des comptes.",
        );
      }
      if (response.status === 400) {
        throw new ImportFileError(
          messageFrom(data) ?? "Le fichier n'a pas pu être lu.",
        );
      }
      throw new ImportFileError(
        "Le serveur n'a pas pu traiter l'import. Réessayez.",
      );
    } finally {
      setIsPending(false);
    }
  }

  return { isPending, importUsers };
}
