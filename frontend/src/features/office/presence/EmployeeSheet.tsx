import type { ReactNode } from "react";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ROLE_LABELS } from "@/features/auth/jwt";
import { POLE_LABELS, fullName, userInitials } from "@/features/users/types";

import { STATUS_META, formatClockTime } from "./model";
import type { PresenceEntry } from "./types";

type Props = {
  entry: PresenceEntry | null;
  /**
   * Where the account sits in the office: a desk text, null when it has no
   * desk in the plan, undefined when the page gives no office plan at all.
   */
  deskText?: string | null;
  /** Waiting requests of this person, with or without the right to answer them. */
  renderRequests?: (id: string) => ReactNode;
  onClose: () => void;
};

const dl = "grid grid-cols-[9rem_1fr] gap-x-3 gap-y-2 text-sm";

/**
 * Details of one account, limited to what the presence endpoint returns for
 * the caller. Planning and history are not shown yet: they are the next step.
 */
export function EmployeeSheet({
  entry,
  deskText,
  renderRequests,
  onClose,
}: Props) {
  return (
    <Sheet open={entry !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="overflow-y-auto">
        {entry && (
          <EmployeeDetails
            entry={entry}
            deskText={deskText}
            renderRequests={renderRequests}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

/** Where the person is today, in words: at their desk, in the building, or elsewhere. */
function whereabouts(entry: PresenceEntry, deskText: string | null): string {
  if (entry.status === "office") {
    return deskText
      ? `Dans le bâtiment, à son bureau : ${deskText}.`
      : "Dans le bâtiment.";
  }
  const desk = deskText ? ` Son bureau (${deskText}) est inoccupé.` : "";
  return `${STATUS_META[entry.status].label}.${desk}`;
}

function EmployeeDetails({
  entry,
  deskText,
  renderRequests,
}: {
  entry: PresenceEntry;
  deskText: string | null | undefined;
  renderRequests: Props["renderRequests"];
}) {
  const meta = STATUS_META[entry.status];
  const Icon = meta.icon;
  const showTimes = entry.status === "office" || entry.status === "remote";

  return (
    <>
      <SheetHeader>
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex size-12 items-center justify-center rounded-full bg-muted text-sm font-semibold"
          >
            {userInitials(entry)}
          </span>
          <div className="min-w-0">
            <SheetTitle className="truncate">{fullName(entry)}</SheetTitle>
            <SheetDescription>{ROLE_LABELS[entry.role]}</SheetDescription>
          </div>
        </div>
      </SheetHeader>

      <div className="space-y-5 px-4 pb-6">
        <section aria-labelledby="employee-status-title" className="space-y-2">
          <h3 id="employee-status-title" className="text-sm font-semibold">
            Statut aujourd'hui
          </h3>
          <p className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-sm font-medium">
            <Icon aria-hidden="true" className="size-4" />
            {meta.label}
          </p>
          <p className="text-xs text-muted-foreground">{meta.description}</p>
        </section>

        {renderRequests?.(entry.id)}

        <section aria-labelledby="employee-info-title" className="space-y-2">
          <h3 id="employee-info-title" className="text-sm font-semibold">
            Informations
          </h3>
          <dl className={dl}>
            <dt className="text-muted-foreground">Département</dt>
            <dd>{entry.pole ? POLE_LABELS[entry.pole] : "Non renseigné"}</dd>
            <dt className="text-muted-foreground">Équipe</dt>
            <dd>
              {entry.teams.length > 0 ? entry.teams.join(", ") : "Aucune"}
            </dd>
            <dt className="text-muted-foreground">Responsable</dt>
            <dd>
              {entry.managers.length > 0
                ? entry.managers.join(", ")
                : "Non renseigné"}
            </dd>
            {showTimes && (
              <>
                <dt className="text-muted-foreground">Arrivée</dt>
                <dd className="tabular-nums">
                  {formatClockTime(entry.arrival)}
                </dd>
                <dt className="text-muted-foreground">Départ</dt>
                <dd className="tabular-nums">
                  {entry.departure
                    ? formatClockTime(entry.departure)
                    : "Pas encore parti"}
                </dd>
              </>
            )}
          </dl>
        </section>

        {deskText !== undefined && (
          <section aria-labelledby="employee-desk-title" className="space-y-2">
            <h3 id="employee-desk-title" className="text-sm font-semibold">
              Bureau
            </h3>
            <p className="text-sm">{whereabouts(entry, deskText)}</p>
            {deskText ? (
              <p className="text-xs text-muted-foreground">
                Son poste est signalé dans la vue 3D du bâtiment.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Aucun poste attribué dans le plan du bureau.
              </p>
            )}
          </section>
        )}

        <p className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
          Le planning et l'historique des présences ne sont pas encore
          disponibles dans cette vue.
        </p>
      </div>
    </>
  );
}
