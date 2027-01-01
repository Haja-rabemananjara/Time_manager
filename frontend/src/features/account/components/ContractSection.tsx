import { Skeleton } from "@/components/ui/skeleton";
import { formatDay } from "@/lib/day";

import { currentContract, useContracts } from "../hooks/use-contracts";

const formatDate = (iso: string) =>
  formatDay(iso, { day: "numeric", month: "long", year: "numeric" });

/** Current work contract of the signed-in user, read only. */
export function ContractSection({ userId }: { userId: string }) {
  const { data, isPending, isError } = useContracts(userId);
  const contract = currentContract(data ?? []);

  return (
    <section className="rounded-xl border border-border bg-card p-6 shadow-soft">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold">Contrat</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Géré par les RH. Une erreur ? Contactez votre gestionnaire.
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">
          Lecture seule
        </span>
      </div>

      {isPending && (
        <div className="mt-5 space-y-3" aria-busy="true">
          <span className="sr-only" role="status">
            Chargement du contrat
          </span>
          <Skeleton aria-hidden className="h-5 w-48" />
          <Skeleton
            aria-hidden
            className="h-5 w-64"
            style={{ animationDelay: "0.15s" }}
          />
          <Skeleton
            aria-hidden
            className="h-5 w-40"
            style={{ animationDelay: "0.3s" }}
          />
        </div>
      )}

      {isError && (
        <p className="mt-5 text-sm text-muted-foreground">
          Le contrat n'a pas pu être chargé.
        </p>
      )}

      {data && !contract && (
        <p className="mt-5 text-sm text-muted-foreground">
          Aucun contrat enregistré pour l'instant.
        </p>
      )}

      {contract && (
        <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Durée hebdomadaire</dt>
            <dd className="mt-1 font-medium tabular-nums">
              {Number(contract.weekly_hours).toLocaleString("fr-FR")} h
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Début du contrat</dt>
            <dd className="mt-1 font-medium">
              {formatDate(contract.start_date)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Fin du contrat</dt>
            <dd className="mt-1 font-medium">
              {contract.end_date ? formatDate(contract.end_date) : "En cours"}
            </dd>
          </div>
        </dl>
      )}
    </section>
  );
}
