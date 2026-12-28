import { CalendarPlusIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ABSENCE_LABELS } from "@/features/planning/types";
import { today } from "@/lib/day";

import { useMyLeaves, useWithdrawLeave } from "./hooks";
import { periodOf } from "./labels";
import { LeaveRequestDialog } from "./LeaveRequestDialog";
import type { LeaveRequest, LeaveStatus } from "./types";

const STATUS: Record<LeaveStatus, { label: string; className: string }> = {
  pending: { label: "En attente", className: "bg-warning-soft text-warning" },
  approved: { label: "Acceptée", className: "bg-primary-soft text-primary" },
  rejected: { label: "Refusée", className: "bg-danger-soft text-danger" },
};

/** The viewer's own requests: ask, follow the answer, withdraw while pending. */
export function MyLeaves() {
  const query = useMyLeaves();
  const withdraw = useWithdrawLeave();
  const [asking, setAsking] = useState(false);
  const [withdrawing, setWithdrawing] = useState<LeaveRequest | null>(null);

  // A leave already over is history: the planning shows it.
  const leaves = query.data?.filter((leave) => leave.end_date >= today()) ?? [];

  const confirmWithdraw = () => {
    if (!withdrawing) return;
    withdraw.mutate(withdrawing.id, {
      onSuccess: () => toast.success("Votre demande de congé a été retirée."),
      onError: (error) => toast.error(error.message),
      onSettled: () => setWithdrawing(null),
    });
  };

  return (
    <section
      aria-labelledby="my-leaves"
      className="mt-5 rounded-xl border border-border bg-card p-5 shadow-soft"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="my-leaves" className="text-base font-semibold">
          Mes demandes de congé
        </h2>
        <Button onClick={() => setAsking(true)}>
          <CalendarPlusIcon aria-hidden />
          Demander un congé
        </Button>
      </div>

      {query.isError && (
        <p role="alert" className="mt-4 text-sm text-danger">
          Vos demandes n'ont pas pu être chargées.
        </p>
      )}
      {query.isSuccess && leaves.length === 0 && (
        <p className="mt-4 text-sm text-muted-foreground">
          Aucune demande en cours.
        </p>
      )}
      {leaves.length > 0 && (
        <ul className="mt-4 divide-y divide-border">
          {leaves.map((leave) => (
            <li
              key={leave.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium">
                    {ABSENCE_LABELS[leave.type]}
                  </p>
                  <Badge className={STATUS[leave.status].className}>
                    {STATUS[leave.status].label}
                  </Badge>
                </div>
                <p className="mt-1 text-sm first-letter:uppercase">
                  {periodOf(leave)}
                </p>
                {leave.decision_comment && (
                  <p className="mt-1 text-sm text-muted-foreground">
                    « {leave.decision_comment} »
                  </p>
                )}
              </div>
              {leave.status === "pending" && (
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Retirer la demande ${periodOf(leave)}`}
                  onClick={() => setWithdrawing(leave)}
                >
                  Retirer
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      <LeaveRequestDialog open={asking} onOpenChange={setAsking} />
      <ConfirmDialog
        open={withdrawing !== null}
        onOpenChange={(open) => !open && setWithdrawing(null)}
        title="Retirer cette demande ?"
        description={
          withdrawing
            ? `Votre demande de congé ${periodOf(withdrawing)} sera retirée. Vous pourrez en refaire une.`
            : ""
        }
        confirmLabel="Retirer la demande"
        destructive
        isPending={withdraw.isPending}
        onConfirm={confirmWithdraw}
      />
    </section>
  );
}
