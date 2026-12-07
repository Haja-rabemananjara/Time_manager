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

/** Every clock of the period, newest first. */
export function ClockHistoryTable({ rows }: { rows: ClockRow[] }) {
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
            <TableCell className="tabular-nums">{row.departure}</TableCell>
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
