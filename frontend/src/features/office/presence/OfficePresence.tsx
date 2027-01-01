import { type ReactNode, useMemo, useState } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import type { Pole } from "@/features/users/types";

import { EmployeeSheet } from "./EmployeeSheet";
import { PresenceFilters } from "./PresenceFilters";
import { PresenceList } from "./PresenceList";
import { PresenceSummary } from "./PresenceSummary";
import {
  DEFAULT_FILTERS,
  filterPresence,
  managerOptions,
  summarizePresence,
  type PresenceFilters as Filters,
} from "./model";
import { usePresenceToday } from "./hooks";

type OfficePresenceProps = {
  /** Department filter driven by the page (service navigation). Uncontrolled when omitted. */
  pole?: Pole | "all";
  /** Called when the user changes the department filter. */
  onPoleChange?: (pole: Pole | "all") => void;
  /** Called with the account picked in the list. Closing the sheet does not call it. */
  onSelectEmployee?: (id: string) => void;
  /** Text locating an account's desk in the office, or null when it has none. */
  describeDesk?: (id: string) => string | null;
  /**
   * Opens the sheet of an account picked outside the list, such as a figure
   * clicked in the 3D view. Pass a new object for each pick, so picking the
   * same person again reopens the sheet.
   */
  sheetRequest?: { id: string } | null;
  /** Waiting requests of an account, shown in its sheet. */
  renderRequests?: (id: string) => ReactNode;
};

/**
 * Presence section of the office page: counters, legend, filters, list and
 * the employee sheet. Everything is derived from the one request made here.
 */
export function OfficePresence({
  pole,
  onPoleChange,
  onSelectEmployee,
  describeDesk,
  sheetRequest = null,
  renderRequests,
}: OfficePresenceProps = {}) {
  const presence = usePresenceToday();
  const entries = useMemo(() => presence.data?.results ?? [], [presence.data]);

  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(
    sheetRequest?.id ?? null,
  );

  // Adjusting state during render when the prop changes, as React recommends
  // over an effect: the sheet opens in the same render as the request.
  const [handledRequest, setHandledRequest] = useState(sheetRequest);
  if (sheetRequest !== handledRequest) {
    setHandledRequest(sheetRequest);
    if (sheetRequest) setSelectedId(sheetRequest.id);
  }

  const effectivePole = pole ?? filters.pole;
  const effectiveFilters = useMemo<Filters>(
    () => ({ ...filters, pole: effectivePole }),
    [filters, effectivePole],
  );

  const summary = useMemo(() => summarizePresence(entries), [entries]);
  const managers = useMemo(() => managerOptions(entries), [entries]);
  const visible = useMemo(
    () => filterPresence(entries, effectiveFilters),
    [entries, effectiveFilters],
  );
  const selected = entries.find((entry) => entry.id === selectedId) ?? null;

  // Only a pick is reported: closing the sheet keeps the desk shown in the
  // 3D view, which the sheet overlay was hiding.
  const selectEmployee = (id: string | null) => {
    setSelectedId(id);
    if (id !== null) onSelectEmployee?.(id);
  };

  const handleFiltersChange = (next: Filters) => {
    setFilters(next);
    if (next.pole !== effectivePole) onPoleChange?.(next.pole);
  };

  if (presence.isPending) {
    return (
      <div role="status" aria-live="polite" className="space-y-3">
        <span className="sr-only">Chargement de la présence…</span>
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (presence.isError) {
    return (
      <p
        role="alert"
        className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm"
      >
        La présence du jour n'a pas pu être chargée. Rechargez la page pour
        réessayer.
      </p>
    );
  }

  return (
    <section aria-labelledby="presence-section-title" className="space-y-5">
      <h2 id="presence-section-title" className="sr-only">
        Présence et employés
      </h2>

      <PresenceSummary summary={summary} />

      <PresenceFilters
        filters={effectiveFilters}
        managers={managers}
        onChange={handleFiltersChange}
      />

      <p role="status" className="text-xs text-muted-foreground">
        {visible.length} employé{visible.length > 1 ? "s" : ""} sur{" "}
        {entries.length}
      </p>

      <PresenceList
        key={JSON.stringify(effectiveFilters)}
        entries={visible}
        selectedId={selectedId}
        onSelect={selectEmployee}
      />

      <EmployeeSheet
        entry={selected}
        deskText={
          selected && describeDesk ? describeDesk(selected.id) : undefined
        }
        renderRequests={renderRequests}
        onClose={() => selectEmployee(null)}
      />
    </section>
  );
}
