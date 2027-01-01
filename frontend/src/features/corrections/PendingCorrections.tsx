import { useState } from "react";
import { toast } from "sonner";

import { RefuseDialog } from "@/components/shared/RefuseDialog";
import { SegmentedControl } from "@/components/shared/SegmentedControl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { WorkMode } from "@/features/dashboard/hooks/use-clock";
import { formatInstant, formatTime } from "@/lib/day";

import { useDecideCorrection, usePendingCorrections } from "./hooks";
import type { Correction } from "./types";

const nameOf = ({ requester }: Correction) =>
  `${requester.first_name} ${requester.last_name}`.trim() || requester.email;

const dayOf = (instant: string) =>
  formatInstant(instant, { weekday: "long", day: "numeric", month: "long" });

const WORK_MODES: { value: WorkMode; label: string }[] = [
  { value: "office", label: "Bureau" },
  { value: "remote", label: "Télétravail" },
];

function kindOf(request: Correction) {
  if (!request.original_clock) return "Pointage oublié";
  return request.original_clock_out ? "Heures à corriger" : "Départ oublié";
}

/** What the clock says today, so that the manager can compare. */
function recorded({ original_clock_in, original_clock_out }: Correction) {
  if (!original_clock_in) return null;
  const departure = original_clock_out
    ? `départ à ${formatTime(original_clock_out)}`
    : "sans départ";
  return `Enregistré : arrivée à ${formatTime(original_clock_in)}, ${departure}`;
}

/** Corrections waiting for the manager: approve, or refuse with a word. */
export function PendingCorrections() {
  const query = usePendingCorrections("team");
  const decide = useDecideCorrection();
  const [refusing, setRefusing] = useState<Correction | null>(null);
  const [modes, setModes] = useState<Record<string, WorkMode>>({});

  if (query.isError) {
    return (
      <p role="alert" className="py-6 text-center text-sm text-danger">
        Les demandes n'ont pas pu être chargées.
      </p>
    );
  }
  if (!query.data) {
    return <Skeleton aria-busy="true" className="h-24 w-full rounded-lg" />;
  }
  if (query.data.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        Aucun pointage à corriger.
      </p>
    );
  }

  const approve = (request: Correction) => {
    const workMode = modes[request.id];
    if (!request.original_clock && !workMode) {
      toast.error("Choisissez le mode de travail de cette journée.");
      return;
    }
    decide.mutate(
      { id: request.id, workMode },
      {
        onSuccess: () =>
          toast.success(`Correction validée pour ${nameOf(request)}.`),
        onError: (error) => toast.error(error.message),
      },
    );
  };

  const refuse = async (comment: string) => {
    if (!refusing) return;
    await decide.mutateAsync({ id: refusing.id, comment });
    toast.success(`Correction refusée pour ${nameOf(refusing)}.`);
  };

  return (
    <>
      <ul className="space-y-3">
        {query.data.map((request) => {
          const name = nameOf(request);
          const before = recorded(request);
          return (
            <li
              key={request.id}
              className="rounded-lg border border-border p-4"
            >
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-medium">{name}</p>
                <Badge className="bg-warning-soft text-warning">
                  {kindOf(request)}
                </Badge>
              </div>
              <p className="mt-1 text-sm first-letter:uppercase">
                {dayOf(request.proposed_clock_in)} : arrivée à{" "}
                {formatTime(request.proposed_clock_in)}, départ à{" "}
                {formatTime(request.proposed_clock_out)}
              </p>
              {before && (
                <p className="mt-1 text-sm text-muted-foreground">{before}</p>
              )}
              <p className="mt-1 text-sm text-muted-foreground">
                « {request.reason} »
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                {!request.original_clock && (
                  <SegmentedControl<WorkMode | "">
                    label={`Mode de travail de ${name}`}
                    value={modes[request.id] ?? ""}
                    options={WORK_MODES}
                    onChange={(mode) =>
                      setModes({ ...modes, [request.id]: mode as WorkMode })
                    }
                  />
                )}
                <Button
                  variant="outline"
                  size="sm"
                  disabled={decide.isPending}
                  aria-label={`Refuser la correction de ${name}`}
                  onClick={() => setRefusing(request)}
                >
                  Refuser
                </Button>
                <Button
                  size="sm"
                  disabled={decide.isPending}
                  aria-label={`Valider la correction de ${name}`}
                  onClick={() => approve(request)}
                >
                  Valider
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <RefuseDialog
        open={refusing !== null}
        title={`Refuser la correction de ${refusing ? nameOf(refusing) : ""} ?`}
        description="Les heures ne changeront pas. Votre explication sera envoyée à la personne."
        isPending={decide.isPending}
        onRefuse={refuse}
        onClose={() => setRefusing(null)}
      />
    </>
  );
}
