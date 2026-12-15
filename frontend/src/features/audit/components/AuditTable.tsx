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

import { describeDetails, targetName } from "../describe";
import { formatParis, shortId } from "../format";
import { actionLabel, entityLabel, type AuditEntry } from "../types";

function AuditRow({ entry }: { entry: AuditEntry }) {
  const [open, setOpen] = useState(false);
  const panelId = `audit-details-${entry.id}`;
  const date = formatParis(entry.occurred_at);
  const target = targetName(entry);
  const lines = describeDetails(entry);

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
          <span className="text-muted-foreground">
            {entityLabel(entry.entity_type)}
          </span>
          {target ? (
            <span className="ml-1.5 font-medium">{target}</span>
          ) : (
            entry.entity_id && (
              <span className="ml-1.5 font-mono text-xs text-muted-foreground">
                {shortId(entry.entity_id)}
              </span>
            )
          )}
        </TableCell>
      </TableRow>
      <TableRow id={panelId} hidden={!open} className="bg-surface-alt">
        <TableCell colSpan={4} className="px-4 py-3">
          {lines.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucun détail pour cette action.
            </p>
          ) : (
            <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1.5 text-sm">
              {lines.map((line) => (
                <Fragment key={line.label}>
                  <dt className="text-muted-foreground">{line.label}</dt>
                  <dd className="font-medium">{line.value}</dd>
                </Fragment>
              ))}
            </dl>
          )}
        </TableCell>
      </TableRow>
    </Fragment>
  );
}

/** Audit lines, newest first; click a line to read what changed. */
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
