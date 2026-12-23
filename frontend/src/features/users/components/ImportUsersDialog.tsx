import { DownloadIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import { ImportFileError, useImportUsers } from "../hooks/use-import-users";
import type { ImportReport } from "../types";

const MAX_BYTES = 1024 * 1024;

const TEMPLATE =
  "email;first_name;last_name;phone;pole;team;weekly_hours\n" +
  "alice.martin@example.com;Alice;Martin;+33612345678;hr;Support;35\n";
// The BOM lets Excel open the accents correctly.
const TEMPLATE_HREF = `data:text/csv;charset=utf-8,%EF%BB%BF${encodeURIComponent(TEMPLATE)}`;

const FIELD_LABELS: Record<string, string> = {
  email: "E-mail",
  first_name: "Prénom",
  last_name: "Nom",
  phone: "Téléphone",
  pole: "Département",
  team: "Équipe",
  weekly_hours: "Heures par semaine",
};

type ImportUsersDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called once accounts were created, so the list can refresh. */
  onImported: () => void;
};

export function ImportUsersDialog({
  open,
  onOpenChange,
  onImported,
}: ImportUsersDialogProps) {
  const { isPending, importUsers } = useImportUsers();
  const [file, setFile] = useState<File | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  function changeOpen(next: boolean) {
    if (!next) {
      setFile(null);
      setReport(null);
      setError(null);
      setInputKey((value) => value + 1);
    }
    onOpenChange(next);
  }

  function pick(selected: File | null) {
    setReport(null);
    setError(null);
    if (selected && selected.size > MAX_BYTES) {
      setFile(null);
      setInputKey((value) => value + 1);
      setError("Le fichier dépasse 1 Mo.");
      return;
    }
    setFile(selected);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!file) return;
    setError(null);
    setReport(null);
    try {
      const result = await importUsers(file);
      setReport(result);
      setFile(null);
      setInputKey((value) => value + 1);
      if (result.created > 0) onImported();
    } catch (failure) {
      setError(
        failure instanceof ImportFileError
          ? failure.message
          : "Le serveur n'a pas pu traiter l'import. Réessayez.",
      );
    }
  }

  const linesToFix = report
    ? new Set(report.errors.map((item) => item.line)).size
    : 0;

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Importer des salariés</DialogTitle>
          <DialogDescription>
            Un fichier CSV, une ligne par personne. Les lignes valides sont
            créées, les autres sont listées pour être corrigées.
          </DialogDescription>
        </DialogHeader>

        <form id="import-form" onSubmit={submit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="import-file">Fichier CSV (UTF-8, 1 Mo max)</Label>
            <Input
              key={inputKey}
              id="import-file"
              type="file"
              accept=".csv,text/csv"
              aria-describedby="import-hint"
              onChange={(event) => pick(event.target.files?.[0] ?? null)}
            />
            <p id="import-hint" className="text-xs text-muted-foreground">
              Colonnes obligatoires : email, first_name, last_name. Facultatives
              : phone, pole, team, weekly_hours. Les nouveaux comptes sont des
              employés.
            </p>
          </div>
          <Button asChild variant="outline" size="sm">
            <a href={TEMPLATE_HREF} download="modele-import-salaries.csv">
              <DownloadIcon aria-hidden />
              Télécharger un modèle
            </a>
          </Button>
        </form>

        {error && (
          <p
            role="alert"
            className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger"
          >
            {error}
          </p>
        )}

        {report && (
          <div role="status" className="space-y-3">
            <p className="rounded-lg bg-muted px-3 py-2 text-sm">
              <strong>
                {report.created} compte{report.created > 1 ? "s" : ""} créé
                {report.created > 1 ? "s" : ""}
              </strong>
              {report.errors.length === 0
                ? ". Aucune erreur."
                : `, ${linesToFix} ligne${linesToFix > 1 ? "s" : ""} à corriger.`}
            </p>
            {report.errors.length > 0 && (
              <div className="max-h-64 overflow-y-auto rounded-lg border border-border">
                <Table>
                  <caption className="sr-only">
                    Lignes du fichier qui n'ont pas été importées
                  </caption>
                  <TableHeader className="sticky top-0 bg-card">
                    <TableRow>
                      <TableHead className="w-20 pl-3">Ligne</TableHead>
                      <TableHead>Champ</TableHead>
                      <TableHead>Problème</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.errors.map((item, index) => (
                      <TableRow key={`${item.line}-${item.field}-${index}`}>
                        <TableCell className="pl-3 tabular-nums">
                          {item.line}
                        </TableCell>
                        <TableCell>
                          {item.field
                            ? (FIELD_LABELS[item.field] ?? item.field)
                            : "Ligne entière"}
                        </TableCell>
                        <TableCell>{item.message}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => changeOpen(false)}>
            Fermer
          </Button>
          <Button
            type="submit"
            form="import-form"
            disabled={!file || isPending}
          >
            {isPending ? "Import en cours…" : "Importer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
