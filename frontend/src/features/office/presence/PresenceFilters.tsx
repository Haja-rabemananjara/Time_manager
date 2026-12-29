import { Search } from "lucide-react";

import { Input } from "@/components/ui/input";
import { POLE_LABELS, type Pole } from "@/features/users/types";

import {
  STATUS_META,
  STATUS_ORDER,
  type PresenceFilters as Filters,
} from "./model";

type Props = {
  filters: Filters;
  managers: string[];
  onChange: (next: Filters) => void;
};

const POLES = Object.keys(POLE_LABELS) as Pole[];

const selectClass =
  "h-9 rounded-md border bg-background px-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Search and filters. Each control has a visible or accessible label. */
export function PresenceFilters({ filters, managers, onChange }: Props) {
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) =>
    onChange({ ...filters, [key]: value });

  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      <div className="relative">
        <label htmlFor="presence-search" className="sr-only">
          Rechercher un employé
        </label>
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          id="presence-search"
          type="search"
          placeholder="Rechercher un employé"
          value={filters.query}
          onChange={(event) => set("query", event.target.value)}
          className="pl-8"
        />
      </div>

      <div className="flex flex-col gap-1">
        <label
          htmlFor="presence-pole"
          className="text-xs text-muted-foreground"
        >
          Département
        </label>
        <select
          id="presence-pole"
          className={selectClass}
          value={filters.pole}
          onChange={(event) =>
            set("pole", event.target.value as Filters["pole"])
          }
        >
          <option value="all">Tous les départements</option>
          {POLES.map((pole) => (
            <option key={pole} value={pole}>
              {POLE_LABELS[pole]}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1">
        <label
          htmlFor="presence-manager"
          className="text-xs text-muted-foreground"
        >
          Manager
        </label>
        <select
          id="presence-manager"
          className={selectClass}
          value={filters.manager}
          onChange={(event) => set("manager", event.target.value)}
        >
          <option value="all">Tous les managers</option>
          {managers.map((manager) => (
            <option key={manager} value={manager}>
              {manager}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1">
        <label
          htmlFor="presence-status"
          className="text-xs text-muted-foreground"
        >
          Statut
        </label>
        <select
          id="presence-status"
          className={selectClass}
          value={filters.status}
          onChange={(event) =>
            set("status", event.target.value as Filters["status"])
          }
        >
          <option value="all">Tous les statuts</option>
          {STATUS_ORDER.map((status) => (
            <option key={status} value={status}>
              {STATUS_META[status].label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
