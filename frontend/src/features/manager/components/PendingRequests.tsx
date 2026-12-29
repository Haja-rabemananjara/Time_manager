import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { PresenceDot } from "@/components/shared/PresenceDot";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Schedule } from "@/features/planning/types";
import { formatDay } from "@/lib/day";

import { DecisionError } from "../api";
import { useDecideRemote } from "../hooks";
import { fullName, initials } from "../insights";

const day = (iso: string) =>
  formatDay(iso, { weekday: "long", day: "numeric", month: "long" });

const hhmm = (time: string) => time.slice(0, 5);

type Decision = "approved" | "rejected";
type DayGroup = { date: string; slots: Schedule[] };
type Refusal = {
  key: string;
  slots: Schedule[];
  name: string;
  /** "jeudi 22 octobre" or "3 jours". */
  what: string;
};
type PersonGroup = {
  user: Schedule["user"];
  days: DayGroup[];
  all: Schedule[];
};

/** One block per person, one line per day: a day can hold several slots. */
function groupByPerson(requests: Schedule[]): PersonGroup[] {
  const people = new Map<string, PersonGroup>();
  for (const request of requests) {
    const person = people.get(request.user.id) ?? {
      user: request.user,
      days: [],
      all: [],
    };
    const existing = person.days.find((entry) => entry.date === request.date);
    if (existing) existing.slots.push(request);
    else person.days.push({ date: request.date, slots: [request] });
    person.all.push(request);
    people.set(request.user.id, person);
  }
  return [...people.values()];
}

const earliest = (a: string, b: string) => (a < b ? a : b);
const latest = (a: string, b: string) => (a > b ? a : b);

/** "09:00 - 17:00" over every slot of the day. */
function span(slots: Schedule[]): string {
  const starts = slots.map((slot) => slot.planned_start);
  const ends = slots.map((slot) => slot.planned_end);
  const start = starts.reduce((a, b) => earliest(a, b), starts[0]);
  const end = ends.reduce((a, b) => latest(a, b), ends[0]);
  return `${hhmm(start)} - ${hhmm(end)}`;
}

/** Remote-work days waiting for the manager's answer. */
export function PendingRequests({
  requests,
}: Readonly<{ requests: Schedule[] }>) {
  const decide = useDecideRemote();
  const [busy, setBusy] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);

  if (requests.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        Aucune demande en attente.
      </p>
    );
  }

  const answer = async (
    key: string,
    slots: Schedule[],
    status: Decision,
    name: string,
  ) => {
    setBusy(key);
    const results = await Promise.allSettled(
      slots.map((slot) => decide.mutateAsync({ id: slot.id, status })),
    );
    setBusy(null);
    const failed = results.filter((result) => result.status === "rejected");
    if (failed.length === 0) {
      toast.success(
        `Télétravail ${status === "approved" ? "accepté" : "refusé"} pour ${name}`,
      );
      return;
    }
    const first = failed[0].reason;
    toast.error(
      first instanceof DecisionError
        ? first.message
        : "La décision n'a pas pu être enregistrée. Réessayez.",
    );
  };

  return (
    <ul className="space-y-3">
      {groupByPerson(requests).map(({ user, days, all }) => {
        const name = fullName(user);
        const several = days.length > 1;
        return (
          <li key={user.id} className="rounded-lg border border-border p-4">
            <div className="flex items-start gap-3">
              <span
                aria-hidden
                className="relative flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground"
              >
                {initials(user)}
                <PresenceDot userId={user.id} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium">{name}</p>
                  <Badge className="bg-info-soft text-info">Télétravail</Badge>
                  {several && (
                    <span className="text-xs text-muted-foreground">
                      {days.length} jours
                    </span>
                  )}
                </div>
                <ul className="mt-1 space-y-2">
                  {days.map(({ date, slots }) => (
                    <li
                      key={date}
                      className="flex flex-wrap items-center justify-between gap-2"
                    >
                      <p className="text-sm first-letter:uppercase">
                        {day(date)} : journée à distance, {span(slots)}
                      </p>
                      {several && (
                        <span className="flex gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busy !== null}
                            aria-label={`Refuser le télétravail de ${name}, ${day(date)}`}
                            onClick={() =>
                              setRefusal({
                                key: date,
                                slots,
                                name,
                                what: `le ${day(date)}`,
                              })
                            }
                          >
                            Refuser
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={busy !== null}
                            aria-label={`Accepter le télétravail de ${name}, ${day(date)}`}
                            onClick={() =>
                              answer(date, slots, "approved", name)
                            }
                          >
                            Accepter
                          </Button>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={busy !== null}
                aria-label={
                  several
                    ? `Refuser les ${days.length} jours de ${name}`
                    : `Refuser le télétravail de ${name}`
                }
                onClick={() =>
                  setRefusal({
                    key: user.id,
                    slots: all,
                    name,
                    what: several
                      ? `les ${days.length} jours demandés`
                      : `le ${day(days[0].date)}`,
                  })
                }
              >
                {several ? "Tout refuser" : "Refuser"}
              </Button>
              <Button
                size="sm"
                disabled={busy !== null}
                aria-label={
                  several
                    ? `Accepter les ${days.length} jours de ${name}`
                    : `Accepter le télétravail de ${name}`
                }
                onClick={() => answer(user.id, all, "approved", name)}
              >
                {several ? "Tout accepter" : "Accepter"}
              </Button>
            </div>
          </li>
        );
      })}
      <ConfirmDialog
        open={refusal !== null}
        onOpenChange={(open) => !open && setRefusal(null)}
        title={`Refuser le télétravail de ${refusal?.name ?? ""} ?`}
        description={`Le télétravail sera refusé pour ${refusal?.what ?? ""}. ${refusal?.name ?? ""} en sera prévenu(e), et la décision ne pourra plus être changée.`}
        confirmLabel="Refuser"
        destructive
        isPending={busy !== null}
        onConfirm={async () => {
          if (!refusal) return;
          await answer(refusal.key, refusal.slots, "rejected", refusal.name);
          setRefusal(null);
        }}
      />
    </ul>
  );
}
