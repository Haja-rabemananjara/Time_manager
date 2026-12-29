import { X } from "lucide-react";

import { OfficeToolButton } from "./OfficeToolButton";
import { ROLE_FILTER_META, STATUS_FILTER_META } from "./filter-meta";
import {
  type FacetCounts,
  ROLE_FILTERS,
  STATUS_FILTERS,
  type SceneFilter,
  isFiltering,
  toggled,
} from "./office-scene/scene-filters";

type OfficeSceneFiltersProps = {
  filter: SceneFilter;
  counts: FacetCounts;
  onChange: (filter: SceneFilter) => void;
};

/** "4 personnes mises en avant sur 7", read out when a filter changes. */
function resultText(filter: SceneFilter, counts: FacetCounts): string {
  const plural = (count: number) => (count > 1 ? "s" : "");
  if (!isFiltering(filter))
    return `${counts.total} personne${plural(counts.total)} affichée${plural(counts.total)}`;
  if (counts.matching === 0) return "Personne ne correspond à ces filtres.";
  return `${counts.matching} personne${plural(counts.matching)} mise${plural(counts.matching)} en avant sur ${counts.total}`;
}

/**
 * Status and role filters of the 3D view. The first click highlights the
 * people who match and dims the others, the second one shows everyone again.
 * A status and a role add up, and each counter follows the other filters.
 */
export function OfficeSceneFilters({
  filter,
  counts,
  onChange,
}: OfficeSceneFiltersProps) {
  return (
    <div className="space-y-2">
      <div
        role="group"
        aria-label="Filtrer par statut"
        className="flex flex-wrap items-center gap-1.5"
      >
        <span aria-hidden="true" className="w-14 text-sm text-muted-foreground">
          Statut
        </span>
        {STATUS_FILTERS.map((status) => {
          const { label, description, icon: Icon } = STATUS_FILTER_META[status];
          return (
            <OfficeToolButton
              key={status}
              pressed={filter.status === status}
              title={description}
              onClick={() => onChange(toggled(filter, "status", status))}
            >
              <Icon aria-hidden="true" className="size-4" />
              {label}
              <span className="tabular-nums">{counts.status[status]}</span>
            </OfficeToolButton>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <div
          role="group"
          aria-label="Filtrer par rôle"
          className="flex flex-wrap items-center gap-1.5"
        >
          <span
            aria-hidden="true"
            className="w-14 text-sm text-muted-foreground"
          >
            Rôle
          </span>
          {ROLE_FILTERS.map((role) => {
            const { label, description, icon: Icon } = ROLE_FILTER_META[role];
            return (
              <OfficeToolButton
                key={role}
                pressed={filter.role === role}
                title={description}
                onClick={() => onChange(toggled(filter, "role", role))}
              >
                <Icon aria-hidden="true" className="size-4" />
                {label}
                <span className="tabular-nums">{counts.role[role]}</span>
              </OfficeToolButton>
            );
          })}
        </div>

        <p role="status" className="text-sm text-muted-foreground">
          {resultText(filter, counts)}
        </p>
        {(filter.status !== null || filter.role !== null) && (
          <OfficeToolButton
            onClick={() => onChange({ ...filter, status: null, role: null })}
          >
            <X aria-hidden="true" className="size-4" />
            Effacer les filtres
          </OfficeToolButton>
        )}
      </div>
    </div>
  );
}
