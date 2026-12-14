import { PresenceDot } from "@/components/shared/PresenceDot";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatMinutes } from "@/features/dashboard/format";
import { cn } from "@/lib/utils";

import { LOW_RATIO, type CollaboratorRow } from "../breakdown";

const hours = (value: number) => formatMinutes(Math.round(value * 60));

/** A dash stands for a figure the contract cannot give, never for a zero. */
function NoContract() {
  return (
    <>
      <span aria-hidden>–</span>
      <span className="sr-only">Sans contrat</span>
    </>
  );
}

/** Hours, contract, overtime, lateness and absences per collaborator. */
export function CollaboratorTable({ rows }: { rows: CollaboratorRow[] }) {
  if (rows.length === 0) {
    return (
      <p className="px-6 py-10 text-center text-sm text-muted-foreground">
        Aucun collaborateur sur cette période.
      </p>
    );
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-5">Collaborateur</TableHead>
          <TableHead className="hidden md:table-cell">Équipe</TableHead>
          <TableHead>Heures réalisées</TableHead>
          <TableHead className="hidden lg:table-cell">
            Par rapport au contrat
          </TableHead>
          <TableHead className="hidden text-right sm:table-cell">
            Heures sup.
          </TableHead>
          <TableHead className="hidden text-right sm:table-cell">
            Retards
          </TableHead>
          <TableHead className="pr-5 text-right">Absences</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const percent =
            row.ratio === null ? null : Math.round(row.ratio * 100);
          return (
            <TableRow key={row.key}>
              <TableCell className="pl-5">
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden
                    className="relative hidden size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground sm:flex"
                  >
                    {row.initials}
                    <PresenceDot userId={row.id} />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-medium">{row.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {row.email}
                    </p>
                  </div>
                </div>
              </TableCell>
              <TableCell className="hidden text-muted-foreground md:table-cell">
                {row.teamName}
              </TableCell>
              <TableCell className="tabular-nums">
                {hours(row.worked)}
                {row.due !== null && (
                  <span className="text-muted-foreground">
                    {" "}
                    / {hours(row.due)}
                  </span>
                )}
              </TableCell>
              <TableCell className="hidden lg:table-cell">
                {percent === null ? (
                  <span className="text-muted-foreground">Sans contrat</span>
                ) : (
                  <div className="flex items-center gap-3">
                    <span
                      aria-hidden
                      className="h-1.5 w-32 rounded-full bg-muted"
                    >
                      <span
                        className={cn(
                          "block h-full rounded-full",
                          (row.ratio ?? 0) < LOW_RATIO
                            ? "bg-warning"
                            : "bg-primary",
                        )}
                        style={{ width: `${Math.min(percent, 100)}%` }}
                      />
                    </span>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {percent} %
                    </span>
                  </div>
                )}
              </TableCell>
              <TableCell className="hidden text-right tabular-nums sm:table-cell">
                {row.overtime === null ? <NoContract /> : hours(row.overtime)}
              </TableCell>
              <TableCell className="hidden text-right tabular-nums sm:table-cell">
                {row.late}
              </TableCell>
              <TableCell className="pr-5 text-right tabular-nums">
                {row.absenceDays} j
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
