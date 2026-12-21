import {
  CheckCheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  EyeIcon,
  MessageSquareTextIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

import { useFeedbackList, useSetFeedbackStatus } from "./hooks";
import {
  CATEGORY_NAMES,
  EMPTY_FILTERS,
  PAGE_SIZE,
  STATUS_LABELS,
  type Feedback,
  type FeedbackFilters,
  type FeedbackStatus,
} from "./types";

const SELECT =
  "h-9 w-44 rounded-md border border-input bg-card px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring";

const STATUS_STYLES: Record<FeedbackStatus, string> = {
  new: "bg-info-soft text-info",
  read: "bg-muted text-muted-foreground",
  done: "bg-success-soft text-success",
};

const sentAt = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris",
  dateStyle: "medium",
  timeStyle: "short",
});

function authorName(feedback: Feedback) {
  const { author } = feedback;
  if (!author) return "Compte supprimé";
  return `${author.first_name} ${author.last_name} · ${author.email}`;
}

const DONE_MESSAGES: Record<FeedbackStatus, string> = {
  new: "L'avis est de nouveau à traiter.",
  read: "L'avis est marqué comme lu.",
  done: "L'avis est marqué comme traité.",
};

/** The next steps an admin can take on a remark. */
const ACTIONS: Record<
  FeedbackStatus,
  { to: FeedbackStatus; label: string; icon: typeof EyeIcon }[]
> = {
  new: [
    { to: "read", label: "Marquer comme lu", icon: EyeIcon },
    { to: "done", label: "Marquer comme traité", icon: CheckCheckIcon },
  ],
  read: [{ to: "done", label: "Marquer comme traité", icon: CheckCheckIcon }],
  done: [{ to: "new", label: "Rouvrir", icon: RotateCcwIcon }],
};

function FeedbackCard({ feedback }: { feedback: Feedback }) {
  const setStatus = useSetFeedbackStatus();

  return (
    <article
      aria-label={`${CATEGORY_NAMES[feedback.category]} du ${sentAt.format(new Date(feedback.created_at))}`}
      className="space-y-3 p-4"
    >
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded-md bg-primary-soft px-2 py-0.5 font-medium text-primary">
          {CATEGORY_NAMES[feedback.category]}
        </span>
        <span
          className={cn(
            "rounded-md px-2 py-0.5 font-medium",
            STATUS_STYLES[feedback.status],
          )}
        >
          {STATUS_LABELS[feedback.status]}
        </span>
        <span className="text-muted-foreground">
          {sentAt.format(new Date(feedback.created_at))}
        </span>
      </div>
      <p className="text-sm whitespace-pre-wrap">{feedback.message}</p>
      <p className="text-xs text-muted-foreground">
        {authorName(feedback)}
        {feedback.page && ` · depuis ${feedback.page}`}
      </p>
      <div className="flex flex-wrap gap-2">
        {ACTIONS[feedback.status].map(({ to, label, icon: Icon }) => (
          <Button
            key={to}
            variant="outline"
            size="sm"
            disabled={setStatus.isPending}
            onClick={() =>
              setStatus.mutate(
                { id: feedback.id, status: to },
                {
                  onSuccess: () => toast.success(DONE_MESSAGES[to]),
                  onError: (error) => toast.error(error.message),
                },
              )
            }
          >
            <Icon aria-hidden />
            {label}
          </Button>
        ))}
      </div>
    </article>
  );
}

/** Remarks sent from Paramètres, for the admins to follow up. */
export function FeedbackPage() {
  const [filters, setFilters] = useState<FeedbackFilters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const query = useFeedbackList(filters, page);
  const data = query.data;
  const isFiltered = Boolean(filters.status || filters.category);
  const pageCount = data ? Math.max(1, Math.ceil(data.count / PAGE_SIZE)) : 1;

  function narrow(changes: Partial<FeedbackFilters>) {
    setFilters((current) => ({ ...current, ...changes }));
    setPage(1);
  }

  return (
    <div className="mx-auto max-w-4xl">
      <header className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Feedback</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Les avis envoyés depuis Paramètres, les plus récents d'abord.
        </p>
      </header>

      <section className="rounded-xl border border-border bg-card shadow-soft">
        <div className="flex flex-wrap gap-4 border-b border-border p-4">
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            Statut
            <select
              value={filters.status}
              onChange={(event) =>
                narrow({
                  status: event.target.value as FeedbackFilters["status"],
                })
              }
              className={SELECT}
            >
              <option value="">Tous les statuts</option>
              {Object.entries(STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            Sujet
            <select
              value={filters.category}
              onChange={(event) =>
                narrow({
                  category: event.target.value as FeedbackFilters["category"],
                })
              }
              className={SELECT}
            >
              <option value="">Tous les sujets</option>
              {Object.entries(CATEGORY_NAMES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {query.isPending && (
          <div
            className="space-y-3 p-4"
            aria-busy="true"
            aria-label="Chargement"
          >
            {Array.from({ length: 3 }, (_, index) => (
              <Skeleton key={index} className="h-24 w-full" />
            ))}
          </div>
        )}

        {query.isError && (
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <span className="flex size-10 items-center justify-center rounded-full bg-danger-soft text-danger">
              <TriangleAlertIcon className="size-5" aria-hidden />
            </span>
            <p className="mt-3 font-medium">
              Les avis n'ont pas pu être chargés.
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
              <MessageSquareTextIcon className="size-5" aria-hidden />
            </span>
            <p className="mt-3 font-medium">
              {isFiltered
                ? "Aucun avis ne correspond à ces filtres"
                : "Aucun avis pour l'instant"}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {isFiltered
                ? "Retirez un filtre pour en voir plus."
                : "Les avis envoyés depuis Paramètres apparaîtront ici."}
            </p>
          </div>
        )}

        {!query.isError && data && data.results.length > 0 && (
          <>
            <div className="divide-y divide-border">
              {data.results.map((feedback) => (
                <FeedbackCard key={feedback.id} feedback={feedback} />
              ))}
            </div>
            <nav
              aria-label="Pagination"
              className="flex items-center justify-between border-t border-border p-4 text-sm"
            >
              <p role="status" className="text-muted-foreground">
                {data.count} avis · page {page} sur {pageCount}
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
