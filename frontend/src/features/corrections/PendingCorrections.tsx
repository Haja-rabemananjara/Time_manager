import { useId, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { formatInstant, formatTime } from "@/lib/day";

import { useDecideCorrection, usePendingCorrections } from "./hooks";
import type { Correction } from "./types";

const nameOf = ({ requester }: Correction) =>
  `${requester.first_name} ${requester.last_name}`.trim() || requester.email;

const dayOf = (instant: string) =>
  formatInstant(instant, { weekday: "long", day: "numeric", month: "long" });

/** Declared departures waiting for the manager: approve, or refuse with a word. */
export function PendingCorrections() {
  const query = usePendingCorrections("team");
  const decide = useDecideCorrection();
  const [refusing, setRefusing] = useState<Correction | null>(null);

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

  const approve = (request: Correction) =>
    decide.mutate(
      { id: request.id },
      {
        onSuccess: () =>
          toast.success(`Départ validé pour ${nameOf(request)}.`),
        onError: (error) => toast.error(error.message),
      },
    );

  return (
    <>
      <ul className="space-y-3">
        {query.data.map((request) => {
          const name = nameOf(request);
          return (
            <li
              key={request.id}
              className="rounded-lg border border-border p-4"
            >
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-medium">{name}</p>
                <Badge className="bg-warning-soft text-warning">
                  Départ oublié
                </Badge>
              </div>
              <p className="mt-1 text-sm first-letter:uppercase">
                {dayOf(request.proposed_clock_in)} : arrivée à{" "}
                {formatTime(request.proposed_clock_in)}, départ déclaré à{" "}
                {formatTime(request.proposed_clock_out)}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                « {request.reason} »
              </p>
              <div className="mt-3 flex justify-end gap-2">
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
      <RefuseDialog request={refusing} onClose={() => setRefusing(null)} />
    </>
  );
}

/** A refusal always says why: the person reads it in their notification. */
function RefuseDialog({
  request,
  onClose,
}: {
  request: Correction | null;
  onClose: () => void;
}) {
  const id = useId();
  const decide = useDecideCorrection();
  const [comment, setComment] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const close = () => {
    setComment("");
    setProblem(null);
    onClose();
  };

  const submit = () => {
    if (!request) return;
    if (!comment.trim()) {
      setProblem("Expliquez en quelques mots pourquoi vous refusez.");
      return;
    }
    decide.mutate(
      { id: request.id, comment: comment.trim() },
      {
        onSuccess: () => {
          toast.success(`Correction refusée pour ${nameOf(request)}.`);
          close();
        },
        onError: (error) => setProblem(error.message),
      },
    );
  };

  return (
    <Dialog open={request !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            Refuser la correction de {request ? nameOf(request) : ""} ?
          </DialogTitle>
          <DialogDescription>
            Le pointage restera à régulariser. Votre explication sera envoyée à
            la personne.
          </DialogDescription>
        </DialogHeader>
        <form
          id={`${id}-form`}
          className="space-y-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <Label htmlFor={`${id}-comment`}>Motif du refus</Label>
          <Textarea
            id={`${id}-comment`}
            rows={3}
            maxLength={500}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
          />
        </form>
        {problem && (
          <p
            role="alert"
            className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger"
          >
            {problem}
          </p>
        )}
        <DialogFooter>
          <Button
            type="submit"
            form={`${id}-form`}
            variant="destructive"
            disabled={decide.isPending}
          >
            {decide.isPending ? "Un instant…" : "Refuser"}
          </Button>
          <Button variant="outline" onClick={close}>
            Annuler
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
