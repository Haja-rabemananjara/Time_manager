import { ChevronRightIcon } from "lucide-react";
import { Fragment, useState } from "react";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

import { formatDetails, formatParis, shortId } from "../format";
import { actionLabel, entityLabel, type AuditEntry } from "../types";

function AuditRow({ entry }: { entry: AuditEntry }) {
  const [open, setOpen] = useState(false);
  const panelId = `audit-details-${entry.id}`;
  const date = formatParis(entry.occurred_at);

  return (
    <Fragment>
      <TableRow className="hover:bg-surface-alt">
        <TableCell className="pl-4 whitespace-nowrap tabular-nums">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={`Détails du ${date}`}
            onClick={() => setOpen((value) => !value)}
            className="-ml-1 inline-flex items-center gap-1.5 rounded px-1 py-0.5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <ChevronRightIcon
              aria-hidden
              className={cn("size-4 transition-transform", open && "rotate-90")}
            />
            {date}
          </button>
        </TableCell>
        <TableCell>
          {entry.actor_name ?? (
            <span className="text-muted-foreground">Système</span>
          )}
        </TableCell>
        <TableCell>{actionLabel(entry.action)}</TableCell>
        <TableCell>
          {entityLabel(entry.entity_type)}
          {entry.entity_id && (
            <span className="ml-1.5 font-mono text-xs text-muted-foreground">
              {shortId(entry.entity_id)}
            </span>
          )}
        </TableCell>
      </TableRow>
      <TableRow id={panelId} hidden={!open} className="bg-surface-alt">
        <TableCell colSpan={4} className="px-4 py-3">
          <pre className="overflow-x-auto font-mono text-xs leading-relaxed">
            {formatDetails(entry.details)}
          </pre>
        </TableCell>
      </TableRow>
    </Fragment>
  );
}

/** Audit lines, newest first; click a line to read its JSON payload. */
export function AuditTable({ entries }: { entries: AuditEntry[] }) {
  return (
    <Table aria-label="Journal d'audit">
      <TableHeader>
        <TableRow>
          <TableHead className="pl-4">Date et heure (Paris)</TableHead>
          <TableHead>Acteur</TableHead>
          <TableHead>Action</TableHead>
          <TableHead>Cible</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {entries.map((entry) => (
          <AuditRow key={entry.id} entry={entry} />
        ))}
      </TableBody>
    </Table>
  );
}
