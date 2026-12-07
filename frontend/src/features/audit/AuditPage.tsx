import {
  ChevronLeftIcon,
  ChevronRightIcon,
  RefreshCwIcon,
  ScrollTextIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

import { AuditFilterBar } from "./components/AuditFilterBar";
import { AuditTable } from "./components/AuditTable";
import { useAuditLogs } from "./hooks";
import { EMPTY_FILTERS, PAGE_SIZE, type AuditFilters } from "./types";

/** Read-only audit log for admins: server-side filters and paging. */
export function AuditPage() {
  const [filters, setFilters] = useState<AuditFilters>(EMPTY_FILTERS);
  const [actorLabel, setActorLabel] = useState("");
  const [page, setPage] = useState(1);

  const rangeInvalid = Boolean(
    filters.from && filters.to && filters.to < filters.from,
  );
  const query = useAuditLogs(filters, page, !rangeInvalid);
  const data = query.data;
  const isFiltered = Object.values(filters).some(Boolean);
  const pageCount = data ? Math.max(1, Math.ceil(data.count / PAGE_SIZE)) : 1;

  function narrow(changes: Partial<AuditFilters>) {
    setFilters((current) => ({ ...current, ...changes }));
    setPage(1);
  }

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6">
        <p className="text-sm text-muted-foreground">
          Traçabilité des actions sensibles
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">
          Journal d'audit
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Les plus récentes d'abord. Les lignes ne peuvent ni être modifiées ni
          supprimées.
        </p>
      </header>

      <section className="rounded-xl border border-border bg-card shadow-soft">
        <AuditFilterBar
          filters={filters}
          actorLabel={actorLabel}
          rangeInvalid={rangeInvalid}
          onActor={(id, label) => {
            setActorLabel(label);
            narrow({ actor: id });
          }}
          onChange={narrow}
        />

        {query.isPending && !rangeInvalid && (
          <div
            className="space-y-3 p-4"
            aria-busy="true"
            aria-label="Chargement"
          >
            {Array.from({ length: 5 }, (_, index) => (
              <Skeleton key={index} className="h-10 w-full" />
            ))}
          </div>
        )}

        {query.isError && (
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <span className="flex size-10 items-center justify-center rounded-full bg-danger-soft text-danger">
              <TriangleAlertIcon className="size-5" aria-hidden />
            </span>
            <p className="mt-3 font-medium">
              Le journal n'a pas pu être chargé.
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Vérifiez votre connexion, puis réessayez.
            </p>
            <Button
              variant="outline"
              className="mt-4"
              onClick={() => void query.refetch()}
            >
              <RefreshCwIcon aria-hidden />
              Réessayer
            </Button>
          </div>
        )}

        {!query.isError && data && data.results.length === 0 && (
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <span className="flex size-10 items-center justify-center rounded-full bg-primary-soft text-primary">
              <ScrollTextIcon className="size-5" aria-hidden />
            </span>
            <p className="mt-3 font-medium">
              {isFiltered
                ? "Aucune entrée ne correspond à ces filtres"
                : "Le journal est vide pour l'instant"}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {isFiltered
                ? "Élargissez la période ou retirez un filtre."
                : "Les actions sensibles apparaîtront ici dès qu'elles auront lieu."}
            </p>
          </div>
        )}

        {!query.isError && data && data.results.length > 0 && (
          <>
            <AuditTable entries={data.results} />
            <nav
              aria-label="Pagination"
              className="flex items-center justify-between border-t border-border p-4 text-sm"
            >
              <p role="status" className="text-muted-foreground">
                {data.count} entrée{data.count > 1 ? "s" : ""} · page {page} sur{" "}
                {pageCount}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!data.previous}
                  onClick={() => setPage((value) => value - 1)}
                >
                  <ChevronLeftIcon aria-hidden />
                  Précédent
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!data.next}
                  onClick={() => setPage((value) => value + 1)}
                >
                  Suivant
                  <ChevronRightIcon aria-hidden />
                </Button>
              </div>
            </nav>
          </>
        )}
      </section>
    </div>
  );
}
