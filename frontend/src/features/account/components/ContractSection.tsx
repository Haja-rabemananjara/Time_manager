import { Skeleton } from "@/components/ui/skeleton";
import { useEffect, useState } from "react";

import { apiFetch } from "@/lib/api-client";

type Contract = {
  id: string;
  weekly_hours: string;
  start_date: string;
  end_date: string | null;
};

type State =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; contract: Contract | null };

const formatDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

/** Current work contract of the signed-in user, read only (GET /v1/contracts/). */
export function ContractSection({ userId }: { userId: string }) {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    apiFetch(`/v1/contracts/?user=${encodeURIComponent(userId)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = (await response.json()) as { results?: Contract[] };
        const contracts = data.results ?? [];
        // The open contract first, otherwise the most recent one.
        const contract =
          contracts.find((item) => item.end_date === null) ??
          contracts[0] ??
          null;
        if (!cancelled) setState({ status: "ready", contract });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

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

      {state.status === "loading" && (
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

      {state.status === "error" && (
        <p className="mt-5 text-sm text-muted-foreground">
          Le contrat n'a pas pu être chargé.
        </p>
      )}

      {state.status === "ready" && !state.contract && (
        <p className="mt-5 text-sm text-muted-foreground">
          Aucun contrat enregistré pour l'instant.
        </p>
      )}

      {state.status === "ready" && state.contract && (
        <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Durée hebdomadaire</dt>
            <dd className="mt-1 font-medium tabular-nums">
              {Number(state.contract.weekly_hours).toLocaleString("fr-FR")} h
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Début du contrat</dt>
            <dd className="mt-1 font-medium">
              {formatDate(state.contract.start_date)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Fin du contrat</dt>
            <dd className="mt-1 font-medium">
              {state.contract.end_date
                ? formatDate(state.contract.end_date)
                : "En cours"}
            </dd>
          </div>
        </dl>
      )}
    </section>
  );
}
