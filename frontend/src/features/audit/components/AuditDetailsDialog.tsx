import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { describeDetails, targetName } from "../describe";
import { formatParisLong } from "../format";
import { summarize } from "../summary";
import { actionLabel, entityLabel, type AuditEntry } from "../types";
import { TargetLink } from "./TargetLink";

type Props = {
  entry: AuditEntry | null;
  onClose: () => void;
};

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </>
  );
}

/** Everything one audit line says, explained in plain words. */
export function AuditDetailsDialog({ entry, onClose }: Props) {
  return (
    <Dialog open={entry !== null} onOpenChange={(open) => !open && onClose()}>
      {entry && (
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{actionLabel(entry.action)}</DialogTitle>
            <DialogDescription className="text-base text-foreground">
              {summarize(entry)}
            </DialogDescription>
          </DialogHeader>

          <section aria-labelledby="audit-when" className="space-y-2">
            <h3 id="audit-when" className="text-sm font-semibold">
              Quand et par qui
            </h3>
            <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1.5 text-sm">
              <Row label="Date">{formatParisLong(entry.occurred_at)}</Row>
              <Row label="Auteur">
                {entry.actor_name ?? "Système (action automatique)"}
              </Row>
              <Row label="Concerne">
                {entityLabel(entry.entity_type)}
                {targetName(entry) && (
                  <>
                    {" · "}
                    <TargetLink entry={entry} />
                  </>
                )}
              </Row>
            </dl>
          </section>

          <section aria-labelledby="audit-what" className="space-y-2">
            <h3 id="audit-what" className="text-sm font-semibold">
              Ce qui a été enregistré
            </h3>
            {describeDetails(entry).length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Aucun détail supplémentaire pour cette action.
              </p>
            ) : (
              <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1.5 text-sm">
                {describeDetails(entry).map((line) => (
                  <Row key={line.label} label={line.label}>
                    {line.value}
                  </Row>
                ))}
              </dl>
            )}
          </section>

          {entry.explanation && (
            <section aria-labelledby="audit-why" className="space-y-2">
              <h3 id="audit-why" className="text-sm font-semibold">
                Pourquoi
              </h3>
              <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1.5 text-sm">
                <Row label="Motif de la demande">
                  {entry.explanation.reason || "—"}
                </Row>
                <Row label="Commentaire du valideur">
                  {entry.explanation.comment || "—"}
                </Row>
              </dl>
              <p className="text-xs text-muted-foreground">
                Lu sur la demande de correction, sans être recopié dans le
                journal.
              </p>
            </section>
          )}

          {/* Folded: only useful to look a line up in the database. */}
          <details className="space-y-2 text-sm">
            <summary className="cursor-pointer font-semibold">
              Identifiants techniques
            </summary>
            <p className="mt-2 text-xs text-muted-foreground">
              Numéros uniques de cette action et de l'élément concerné, pour
              retrouver la ligne en base. Inutiles pour la lecture courante.
            </p>
            <dl className="mt-2 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1.5 text-xs">
              <Row label="N° de l'action">
                <span className="font-mono break-all">{entry.id}</span>
              </Row>
              {entry.entity_id && (
                <Row label="N° de l'élément concerné">
                  <span className="font-mono break-all">{entry.entity_id}</span>
                </Row>
              )}
            </dl>
          </details>

          <p className="text-xs text-muted-foreground">
            Cette ligne est conservée telle quelle : elle ne peut être ni
            modifiée ni supprimée. Les valeurs personnelles (e-mail, téléphone,
            motif d'absence) ne sont jamais enregistrées dans le journal.
          </p>
        </DialogContent>
      )}
    </Dialog>
  );
}
