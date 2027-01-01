import { useState } from "react";
import { toast } from "sonner";

import { RefuseDialog } from "@/components/shared/RefuseDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ABSENCE_LABELS, personName } from "@/features/planning/types";

import { useDecideLeave, usePendingLeaves } from "./hooks";
import { periodOf } from "./labels";
import type { LeaveRequest } from "./types";

const nameOf = ({ requester }: LeaveRequest) =>
  personName(requester) || requester.email;

/** Leave requests waiting for the manager: accept, or refuse with a word. */
export function PendingLeaves() {
  const query = usePendingLeaves();

  if (query.isError) {
    return (
      <p role="alert" className="py-6 text-center text-sm text-danger">
        Les demandes de congé n'ont pas pu être chargées.
      </p>
    );
  }
  if (!query.data) {
    return <Skeleton aria-busy="true" className="h-24 w-full rounded-lg" />;
  }
  if (query.data.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        Aucune demande de congé en attente.
      </p>
    );
  }

  return <LeaveDecisions leaves={query.data} />;
}

/** The same buttons wherever these requests are shown. */
export function LeaveDecisions({
  leaves,
}: Readonly<{ leaves: LeaveRequest[] }>) {
  const decide = useDecideLeave();
  const [refusing, setRefusing] = useState<LeaveRequest | null>(null);
  const accept = async (leave: LeaveRequest) => {
    try {
      await decide.mutateAsync({ id: leave.id });
      toast.success(`Congé accepté pour ${nameOf(leave)}.`);
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  const refuse = async (comment: string) => {
    if (!refusing) return;
    await decide.mutateAsync({ id: refusing.id, comment });
    toast.success(`Congé refusé pour ${nameOf(refusing)}.`);
  };

  return (
    <>
      <ul className="space-y-3">
        {leaves.map((leave) => {
          const name = nameOf(leave);
          const period = periodOf(leave);
          return (
            <li
              key={leave.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-4"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium">{name}</p>
                  <Badge className="bg-info-soft text-info">
                    {ABSENCE_LABELS[leave.type]}
                  </Badge>
                </div>
                <p className="mt-1 text-sm first-letter:uppercase">{period}</p>
              </div>
              <div className="ml-auto flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={decide.isPending}
                  aria-label={`Refuser le congé de ${name}, ${period}`}
                  onClick={() => setRefusing(leave)}
                >
                  Refuser
                </Button>
                <Button
                  size="sm"
                  disabled={decide.isPending}
                  aria-label={`Accepter le congé de ${name}, ${period}`}
                  onClick={() => accept(leave)}
                >
                  Accepter
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <RefuseDialog
        open={refusing !== null}
        title={`Refuser le congé de ${refusing ? nameOf(refusing) : ""} ?`}
        description="Aucune absence ne sera enregistrée. Votre explication sera envoyée à la personne."
        isPending={decide.isPending}
        onRefuse={refuse}
        onClose={() => setRefusing(null)}
      />
    </>
  );
}
