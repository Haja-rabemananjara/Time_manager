import { PencilLineIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatMinutes } from "@/features/dashboard/format";

import type { ClockRow } from "../analysis";

type Props = {
  rows: ClockRow[];
  /** Clocks with a correction request waiting for the manager. */
  pending?: Set<string>;
  onDeclare?: (row: ClockRow) => void;
};

/** Every clock of the period, newest first. */
export function ClockHistoryTable({
  rows,
  pending = new Set(),
  onDeclare,
}: Props) {
  if (rows.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Aucun pointage sur cette période.
      </p>
    );
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Jour</TableHead>
          <TableHead>Arrivée</TableHead>
          <TableHead>Départ</TableHead>
          <TableHead className="text-right">Durée</TableHead>
          <TableHead className="hidden sm:table-cell">Mode</TableHead>
          <TableHead className="hidden sm:table-cell">Statut</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id}>
            <TableCell className="first-letter:uppercase">{row.day}</TableCell>
            <TableCell className="tabular-nums">{row.arrival}</TableCell>
            <TableCell className="tabular-nums">
              {!row.fixable ? (
                row.departure
              ) : pending.has(row.id) ? (
                <span className="text-xs text-muted-foreground">
                  Demande envoyée
                </span>
              ) : onDeclare ? (
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Déclarer mon départ du ${row.day}`}
                  onClick={() => onDeclare(row)}
                >
                  <PencilLineIcon aria-hidden />
                  Déclarer mon départ
                </Button>
              ) : (
                row.departure
              )}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {row.minutes === null ? "–" : formatMinutes(row.minutes)}
            </TableCell>
            <TableCell className="hidden sm:table-cell">{row.mode}</TableCell>
            <TableCell className="hidden sm:table-cell">{row.status}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
