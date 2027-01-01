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
import {
  addDays,
  dayOf,
  formatInstant,
  formatTime,
  instantAt,
  today,
} from "@/lib/day";

import { useCreateCorrection } from "./hooks";

/** The clock to correct; `clockOut` is null when the departure is missing. */
export type CorrectedClock = {
  id: string;
  clockIn: string;
  clockOut: string | null;
};

type Props = {
  /** null to add a day nobody clocked. */
  clock: CorrectedClock | null;
  onClose: () => void;
};

/** What the dialog says for each of the three requests. */
function textsFor(clock: CorrectedClock | null) {
  if (!clock)
    return {
      title: "Ajouter un pointage oublié",
      example: "Ex. : en télétravail ce jour-là, j'ai oublié de pointer…",
    };
  if (!clock.clockOut)
    return {
      title: "Déclarer mon heure de départ",
      example: "Ex. : oubli en partant, badge resté au bureau…",
    };
  return {
    title: "Corriger mon pointage",
    example: "Ex. : pointage fait en retard, après une réunion…",
  };
}

/** The first instant when the time was left as it is: it keeps its seconds. */
function keepOrSet(instant: string | null, day: string, time: string) {
  if (instant && formatTime(instant) === time) return instant;
  return instantAt(day, time);
}

/**
 * Tells the manager the real times. Nothing changes until the manager
 * approves: the hours stay as they are meanwhile.
 */
export function CorrectionDialog({ clock, onClose }: Readonly<Props>) {
  const id = useId();
  const create = useCreateCorrection();
  const [day, setDay] = useState(clock ? dayOf(clock.clockIn) : "");
  const [arrival, setArrival] = useState(
    clock ? formatTime(clock.clockIn) : "",
  );
  const [departure, setDeparture] = useState(
    clock?.clockOut ? formatTime(clock.clockOut) : "",
  );
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const { title, example } = textsFor(clock);

  const submit = () => {
    if (!day || !arrival || !departure) {
      setProblem("Indiquez le jour, l'heure d'arrivée et l'heure de départ.");
      return;
    }
    const clockIn = keepOrSet(clock?.clockIn ?? null, day, arrival);
    // A night shift ends on the next day: the departure keeps its own day.
    const lastDay = clock?.clockOut ? dayOf(clock.clockOut) : day;
    const clockOut = keepOrSet(clock?.clockOut ?? null, lastDay, departure);
    if (new Date(clockOut) <= new Date(clockIn)) {
      setProblem(`Le départ doit être après l'arrivée (${arrival}).`);
      return;
    }
    if (clock && clockIn === clock.clockIn && clockOut === clock.clockOut) {
      setProblem("Changez l'heure d'arrivée ou l'heure de départ.");
      return;
    }
    if (!reason.trim()) {
      setProblem("Indiquez la raison en quelques mots.");
      return;
    }
    setProblem(null);
    create.mutate(
      {
        original_clock_id: clock?.id ?? null,
        proposed_clock_in: clockIn,
        proposed_clock_out: clockOut,
        reason: reason.trim(),
      },
      {
        onSuccess: () => {
          toast.success("Demande envoyée. Votre manager va la vérifier.");
          onClose();
        },
        onError: (error) => setProblem(error.message),
      },
    );
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {clock && (
              <span className="block first-letter:uppercase">
                {formatInstant(clock.clockIn, {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                })}
              </span>
            )}
            Votre manager validera les heures avant qu'elles comptent.
          </DialogDescription>
        </DialogHeader>
        <form
          id={`${id}-form`}
          noValidate
          className="grid grid-cols-2 gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          {!clock && (
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor={`${id}-day`}>Jour</Label>
              <Input
                id={`${id}-day`}
                type="date"
                min={addDays(today(), -29)}
                max={today()}
                value={day}
                onChange={(event) => setDay(event.target.value)}
              />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-arrival`}>Heure d'arrivée</Label>
            <Input
              id={`${id}-arrival`}
              type="time"
              value={arrival}
              onChange={(event) => setArrival(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-departure`}>Heure de départ</Label>
            <Input
              id={`${id}-departure`}
              type="time"
              value={departure}
              onChange={(event) => setDeparture(event.target.value)}
            />
          </div>
          <div className="col-span-2 space-y-1.5">
            <Label htmlFor={`${id}-reason`}>Motif</Label>
            <Textarea
              id={`${id}-reason`}
              rows={3}
              maxLength={500}
              placeholder={example}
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
          <Button variant="outline" onClick={onClose}>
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
