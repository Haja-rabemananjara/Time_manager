import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Schedule } from "@/features/planning/types";

import { fullName, initials } from "../insights";

const day = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

/** Remote-work days waiting for an answer. Answering needs a backend route. */
export function PendingRequests({ requests }: { requests: Schedule[] }) {
  if (requests.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        Aucune demande en attente.
      </p>
    );
  }

  return (
    <ul className="space-y-3">
      {requests.map((request) => (
        <li key={request.id} className="rounded-lg border border-border p-4">
          <div className="flex items-start gap-3">
            <span
              aria-hidden
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground"
            >
              {initials(request.user)}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-medium">{fullName(request.user)}</p>
                <Badge className="bg-info-soft text-info">Télétravail</Badge>
              </div>
              <p className="mt-1 text-sm first-letter:uppercase">
                {day(request.date)} : journée à distance,{" "}
                {request.planned_start.slice(0, 5)} -{" "}
                {request.planned_end.slice(0, 5)}
              </p>
            </div>
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled
              title="La validation arrive avec la route backend dédiée."
            >
              Refuser
            </Button>
            <Button
              size="sm"
              disabled
              title="La validation arrive avec la route backend dédiée."
            >
              Valider
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
