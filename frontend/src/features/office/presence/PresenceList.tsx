import { useState } from "react";

import { PaginationBar } from "@/components/shared/PaginationBar";
import { POLE_LABELS, fullName, userInitials } from "@/features/users/types";
import { cn } from "@/lib/utils";

import { STATUS_META, formatClockTime } from "./model";
import type { PresenceEntry } from "./types";

type Props = {
  entries: PresenceEntry[];
  selectedId: string | null;
  onSelect: (id: string) => void;
};

const PAGE_SIZE = 15;

/**
 * One row per account: the status is shown by icon and text, never by colour
 * alone. Unavailable people carry no times and no reason. Give the list a new
 * `key` when the filters change: it starts again from the first page.
 */
export function PresenceList({ entries, selectedId, onSelect }: Props) {
  const [chosenPage, setChosenPage] = useState(1);
  const pageCount = Math.ceil(entries.length / PAGE_SIZE);
  // The list is refreshed every minute and can get shorter than the page shown.
  const page = Math.min(chosenPage, pageCount);
  const shown = entries.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  if (entries.length === 0) {
    return (
      <p
        role="status"
        className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground"
      >
        Aucun employé ne correspond aux filtres.
      </p>
    );
  }

  return (
    <div className="rounded-lg border">
      <ul aria-label="Employés et statuts de présence" className="divide-y">
        {shown.map((entry) => {
          const meta = STATUS_META[entry.status];
          const Icon = meta.icon;
          const name = fullName(entry);
          const pole = entry.pole
            ? POLE_LABELS[entry.pole]
            : "Sans département";
          const showTimes =
            entry.status === "office" || entry.status === "remote";
          return (
            <li key={entry.id}>
              <button
                type="button"
                onClick={() => onSelect(entry.id)}
                aria-current={selectedId === entry.id ? "true" : undefined}
                className={cn(
                  "flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring",
                  selectedId === entry.id && "bg-muted",
                )}
              >
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold"
                >
                  {userInitials(entry)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {pole}
                  </span>
                </span>
                {showTimes && (
                  <span className="hidden text-xs tabular-nums text-muted-foreground sm:block">
                    {formatClockTime(entry.arrival)} →{" "}
                    {formatClockTime(entry.departure)}
                  </span>
                )}
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium",
                    meta.badge,
                  )}
                >
                  <Icon aria-hidden="true" className="size-3.5" />
                  {meta.label}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {pageCount > 1 && (
        <PaginationBar
          label={`Page ${page} sur ${pageCount}`}
          hasPrevious={page > 1}
          hasNext={page < pageCount}
          onPrevious={() => setChosenPage(page - 1)}
          onNext={() => setChosenPage(page + 1)}
        />
      )}
    </div>
  );
}
