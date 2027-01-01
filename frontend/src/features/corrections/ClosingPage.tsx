import { BellRingIcon, CircleCheckIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ErrorState } from "@/components/shared/ErrorState";
import { SegmentedControl } from "@/components/shared/SegmentedControl";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  addMonths,
  dayOf,
  daysBetween,
  endOfMonth,
  formatDay,
  formatInstant,
  formatTime,
  today,
} from "@/lib/day";

import { useClosing, useRemindManager } from "./hooks";
import type { ClosingGroup } from "./types";

type Person = ClosingGroup["corrections"][number]["requester"];

const nameOf = (person: Person) =>
  `${person.first_name} ${person.last_name}`.trim() || person.email;

const plural = (count: number, one: string, many: string) =>
  `${count} ${count > 1 ? many : one}`;

const waitingText = (count: number) =>
  plural(count, "correction à valider", "corrections à valider");

const undeclaredText = (count: number) =>
  plural(count, "départ oublié non déclaré", "départs oubliés non déclarés");

function age(createdAt: string) {
  const days = daysBetween(dayOf(createdAt), today());
  return days <= 0
    ? "demandée aujourd'hui"
    : `en attente depuis ${plural(days, "jour", "jours")}`;
}

function ManagerCard({ group, until }: { group: ClosingGroup; until: string }) {
  const remind = useRemindManager(until);
  const { manager, corrections, undeclared, reminded_today } = group;
  const name = manager ? nameOf(manager) : "Sans manager";

  const send = (id: string) =>
    remind.mutate(id, {
      onSuccess: ({ sent }) =>
        sent
          ? toast.success(`Relance envoyée à ${name}.`)
          : toast.info(`${name} a déjà été relancé aujourd'hui.`),
      onError: (error) => toast.error(error.message),
    });

  return (
    <section
      aria-label={name}
      className="rounded-xl border border-border bg-card p-5 shadow-soft sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">{name}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {corrections.length === 0
              ? "0 correction à faire"
              : waitingText(corrections.length)}
            {corrections.length > 0 &&
              undeclared > 0 &&
              ` · ${undeclaredText(undeclared)}`}
          </p>
          {!manager && corrections.length > 0 && (
            <p className="mt-1 text-sm text-muted-foreground">
              À décider par un administrateur, depuis le tableau de bord.
            </p>
          )}
        </div>
        {manager && corrections.length > 0 && (
          <Button
            variant="outline"
            disabled={reminded_today || remind.isPending}
            aria-label={
              reminded_today
                ? `${name} : relance envoyée aujourd'hui`
                : `Relancer ${name}`
            }
            onClick={() => send(manager.id)}
          >
            <BellRingIcon aria-hidden />
            {reminded_today ? "Relance envoyée aujourd'hui" : "Relancer"}
          </Button>
        )}
      </div>
      {corrections.length > 0 && (
        <ul className="mt-4 divide-y divide-border text-sm">
          {corrections.map((request) => (
            <li
              key={request.id}
              className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2.5"
            >
              <span>
                <span className="font-medium">{nameOf(request.requester)}</span>{" "}
                ·{" "}
                {formatInstant(request.proposed_clock_in, {
                  day: "numeric",
                  month: "long",
                })}
                , {formatTime(request.proposed_clock_in)} –{" "}
                {formatTime(request.proposed_clock_out)}
              </span>
              <span className="text-muted-foreground">
                {age(request.created_at)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** For HR: what still has to be settled before the hours of a month are final. */
export function ClosingPage() {
  const [offset, setOffset] = useState<"0" | "-1">("0");
  const monthEnd = (count: number) => endOfMonth(addMonths(today(), count));
  const until = monthEnd(Number(offset));
  const query = useClosing(until);
  const month = (day: string) =>
    formatDay(day, { month: "long", year: "numeric" });

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Avant clôture</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Pointages encore à régler jusqu'au{" "}
            {formatDay(until, { day: "numeric", month: "long" })}, mois
            précédents compris.
          </p>
        </div>
        <SegmentedControl
          label="Mois à clôturer"
          value={offset}
          options={[
            { value: "-1", label: month(monthEnd(-1)) },
            { value: "0", label: month(monthEnd(0)) },
          ]}
          onChange={setOffset}
        />
      </header>

      {query.isPending && (
        <Skeleton aria-busy="true" className="h-48 w-full rounded-xl" />
      )}
      {query.isError && (
        <ErrorState
          title="Les anomalies n'ont pas pu être chargées."
          onRetry={() => void query.refetch()}
        />
      )}
      {query.data &&
        (query.data.groups.length === 0 ? (
          <div className="flex flex-col items-center rounded-xl border border-border bg-card px-6 py-14 text-center shadow-soft">
            <CircleCheckIcon aria-hidden className="size-8 text-success" />
            <p className="mt-3 font-medium">
              Rien en attente : la période peut être clôturée.
            </p>
          </div>
        ) : (
          <>
            <p role="status" className="text-sm font-medium">
              {waitingText(query.data.total_corrections)} ·{" "}
              {undeclaredText(query.data.total_undeclared)}
            </p>
            {query.data.total_undeclared > 0 && (
              <p className="text-sm text-muted-foreground">
                Un départ oublié compte 0 h tant que le salarié n'a pas demandé
                une correction dans « Mes pointages ».
              </p>
            )}
            {query.data.groups.map((group) => (
              <ManagerCard
                key={group.manager?.id ?? "none"}
                group={group}
                until={until}
              />
            ))}
          </>
        ))}
      {query.data && query.data.total_expired > 0 && (
        <p className="text-sm text-muted-foreground">
          {plural(
            query.data.total_expired,
            "départ oublié est trop ancien",
            "départs oubliés sont trop anciens",
          )}{" "}
          pour être corrigés (plus de 30 jours). Ces pointages comptent 0 h et
          ne bloquent pas la clôture.
        </p>
      )}
    </div>
  );
}
