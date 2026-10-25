import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Schedule } from "@/features/planning/types";

import { DecisionError } from "../api";
import { useDecideRemote } from "../hooks";
import { fullName, initials } from "../insights";

const day = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

type Decision = "approved" | "rejected";

/** Remote-work days waiting for the manager's answer. */
export function PendingRequests({ requests }: { requests: Schedule[] }) {
  const decide = useDecideRemote();

  if (requests.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        Aucune demande en attente.
      </p>
    );
  }

  const answer = (request: Schedule, status: Decision) =>
    decide.mutate(
      { id: request.id, status },
      {
        onSuccess: () =>
          toast.success(
            `Télétravail ${status === "approved" ? "accepté" : "refusé"} pour ${fullName(request.user)}`,
          ),
        onError: (error) =>
          toast.error(
            error instanceof DecisionError
              ? error.message
              : "La décision n'a pas pu être enregistrée. Réessayez.",
          ),
      },
    );

  return (
    <ul className="space-y-3">
      {requests.map((request) => {
        const name = fullName(request.user);
        const busy = decide.isPending && decide.variables?.id === request.id;
        return (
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
                  <p className="text-sm font-medium">{name}</p>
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
                disabled={busy}
                aria-label={`Refuser le télétravail de ${name}`}
                onClick={() => answer(request, "rejected")}
              >
                Refuser
              </Button>
              <Button
                size="sm"
                disabled={busy}
                aria-label={`Accepter le télétravail de ${name}`}
                onClick={() => answer(request, "approved")}
              >
                Accepter
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
