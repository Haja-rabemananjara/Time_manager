import { RefreshCwIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Schedule } from "@/features/planning/types";
import { formatDay } from "@/lib/day";

import { RequestError } from "../api";
import { useCancelRemoteDay, useMyRemoteRequests } from "../hooks";

type Answer = "pending" | "approved" | "rejected";

const STATUS: Record<Answer, { label: string; className: string }> = {
  pending: { label: "En attente", className: "bg-warning-soft text-warning" },
  approved: { label: "Acceptée", className: "bg-success-soft text-success" },
  rejected: { label: "Refusée", className: "bg-danger-soft text-danger" },
};

const answerOf = (slot: Schedule): Answer =>
  slot.remote_status === "" ? "pending" : slot.remote_status;

const whenOf = (slot: Schedule) =>
  `${formatDay(slot.date, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  })}, ${slot.planned_start.slice(0, 5)} - ${slot.planned_end.slice(0, 5)}`;

/** The viewer's remote days asked to the manager, the nearest first. */
export function MyRemoteRequests({ userId }: Readonly<{ userId: string }>) {
  const query = useMyRemoteRequests(userId);
  const cancel = useCancelRemoteDay();
  const [toCancel, setToCancel] = useState<Schedule | null>(null);

  async function confirm() {
    if (!toCancel) return;
    try {
      await cancel.mutateAsync(toCancel.id);
      toast.success("Votre demande de télétravail a été retirée.");
    } catch (error) {
      toast.error(
        error instanceof RequestError
          ? error.message
          : "La demande n'a pas pu être retirée. Réessayez.",
      );
    } finally {
      setToCancel(null);
    }
  }

  if (query.isPending) {
    return (
      <div className="space-y-3" aria-label="Chargement des demandes">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    );
  }
  if (query.isError) {
    return (
      <div role="alert" className="py-4 text-center">
        <p className="text-sm">Vos demandes n'ont pas pu être chargées.</p>
        <Button
          variant="outline"
          className="mt-3"
          onClick={() => void query.refetch()}
        >
          <RefreshCwIcon aria-hidden />
          Réessayer
        </Button>
      </div>
    );
  }
  if (query.data.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Aucune demande de télétravail.
      </p>
    );
  }

  const slots = [...query.data].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <>
      <ul className="divide-y divide-border">
        {slots.map((slot) => {
          const status = STATUS[answerOf(slot)];
          return (
            <li
              key={slot.id}
              className="flex flex-wrap items-center gap-3 py-3"
            >
              <div className="min-w-0 flex-1">
                <Badge className={status.className}>{status.label}</Badge>
                <p className="mt-1 text-sm first-letter:uppercase">
                  {whenOf(slot)}
                </p>
              </div>
              {answerOf(slot) === "pending" && (
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Retirer le télétravail du ${whenOf(slot)}`}
                  onClick={() => setToCancel(slot)}
                >
                  Retirer
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <ConfirmDialog
        open={toCancel !== null}
        onOpenChange={(open) => !open && setToCancel(null)}
        title="Retirer cette demande ?"
        description={toCancel ? `Télétravail : ${whenOf(toCancel)}.` : ""}
        confirmLabel="Retirer la demande"
        onConfirm={confirm}
        isPending={cancel.isPending}
      />
    </>
  );
}
