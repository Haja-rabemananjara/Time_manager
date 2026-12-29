import { useId, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { dayOf, formatInstant, formatTime, instantAt } from "@/lib/day";

import { useCreateCorrection } from "./hooks";

/** The clock left without a departure. */
export type ForgottenClock = { id: string; clock_in: string };

type Props = {
  clock: ForgottenClock | null;
  onOpenChange: (open: boolean) => void;
};

/**
 * Tells the manager when the person really left. Nothing changes until the
 * manager approves: the clock keeps counting zero hours meanwhile.
 */
export function DeclareDepartureDialog({ clock, onOpenChange }: Props) {
  const id = useId();
  const create = useCreateCorrection();
  const [time, setTime] = useState("");
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const close = () => {
    setTime("");
    setReason("");
    setProblem(null);
    create.reset();
    onOpenChange(false);
  };

  const arrival = clock ? formatTime(clock.clock_in) : "";
  const day = clock
    ? formatInstant(clock.clock_in, {
        weekday: "long",
        day: "numeric",
        month: "long",
      })
    : "";

  const submit = () => {
    if (!clock) return;
    if (time <= arrival) {
      setProblem(`Le départ doit être après votre arrivée (${arrival}).`);
      return;
    }
    if (!reason.trim()) {
      setProblem("Indiquez en quelques mots pourquoi le départ manque.");
      return;
    }
    setProblem(null);
    create.mutate(
      {
        original_clock_id: clock.id,
        proposed_clock_in: clock.clock_in,
        proposed_clock_out: instantAt(dayOf(clock.clock_in), time),
        reason: reason.trim(),
      },
      {
        onSuccess: () => {
          toast.success("Demande envoyée. Votre manager va la vérifier.");
          close();
        },
        onError: (error) => setProblem(error.message),
      },
    );
  };

  return (
    <Dialog open={clock !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Déclarer mon heure de départ</DialogTitle>
          <DialogDescription>
            <span className="first-letter:uppercase">{day}</span>, arrivée à{" "}
            {arrival}. Votre manager validera l'heure avant qu'elle compte.
          </DialogDescription>
        </DialogHeader>
        <form
          id={`${id}-form`}
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-time`}>Heure de départ</Label>
            <Input
              id={`${id}-time`}
              type="time"
              required
              value={time}
              onChange={(event) => setTime(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-reason`}>Motif</Label>
            <Textarea
              id={`${id}-reason`}
              rows={3}
              maxLength={500}
              placeholder="Ex. : oubli en partant, badge resté au bureau…"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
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
          <Button variant="outline" onClick={close}>
            Annuler
          </Button>
          <Button type="submit" form={`${id}-form`} disabled={create.isPending}>
            {create.isPending ? "Un instant…" : "Envoyer la demande"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
