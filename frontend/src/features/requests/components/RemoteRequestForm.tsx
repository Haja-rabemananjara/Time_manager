import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { canBeRemote } from "@/features/planning/week";
import { addDays, today } from "@/lib/day";

import { RequestError } from "../api";
import { useRequestRemoteDay } from "../hooks";

/** Today, or the next day remote work can be asked for (weekend, public holiday). */
function firstWorkday() {
  const now = today();
  return Array.from({ length: 7 }, (_, index) => addDays(now, index)).find(
    (day) => canBeRemote(day, now),
  )!;
}

/** A remote day asked to the manager, the same request as in the Planning. */
export function RemoteRequestForm({ userId }: Readonly<{ userId: string }>) {
  const [date, setDate] = useState(firstWorkday);
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("17:00");
  const ask = useRequestRemoteDay();
  const wrongDay = date !== "" && !canBeRemote(date);
  const wrongOrder = end <= start;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (wrongDay || wrongOrder) return;
    try {
      const slot = await ask.mutateAsync({ userId, date, start, end });
      toast.success(
        slot?.remote_status === "approved"
          ? "Votre journée de télétravail est enregistrée."
          : "Votre demande de télétravail a été envoyée.",
      );
    } catch (error) {
      toast.error(
        error instanceof RequestError
          ? error.message
          : "La demande n'a pas pu être envoyée. Réessayez.",
      );
    }
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-4"
      aria-label="Demander le télétravail"
    >
      <div className="space-y-1.5">
        <Label htmlFor="remote-date">Jour</Label>
        <Input
          id="remote-date"
          type="date"
          min={today()}
          value={date}
          required
          aria-invalid={wrongDay}
          aria-describedby={wrongDay ? "remote-date-error" : undefined}
          onChange={(event) => setDate(event.target.value)}
        />
        {wrongDay && (
          <p id="remote-date-error" className="text-sm text-destructive">
            Choisissez un jour à venir, du lundi au vendredi, hors jour férié.
          </p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="remote-start">Début</Label>
          <Input
            id="remote-start"
            type="time"
            value={start}
            required
            onChange={(event) => setStart(event.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="remote-end">Fin</Label>
          <Input
            id="remote-end"
            type="time"
            value={end}
            required
            aria-invalid={wrongOrder}
            onChange={(event) => setEnd(event.target.value)}
          />
        </div>
      </div>
      {wrongOrder && (
        <p className="text-sm text-destructive">
          La fin doit venir après le début.
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Si ce jour est déjà planifié au bureau, il garde ses horaires.
      </p>
      <Button
        type="submit"
        className="w-full"
        disabled={ask.isPending || wrongDay || wrongOrder}
      >
        Envoyer la demande
      </Button>
    </form>
  );
}
