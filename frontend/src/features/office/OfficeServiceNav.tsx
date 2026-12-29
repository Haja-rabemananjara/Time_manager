import { Building, LayoutGrid } from "lucide-react";

import { OfficeToolButton } from "./OfficeToolButton";
import { BUILDINGS } from "./office-scene/buildings";
import type { TeamKey } from "./office-scene/layout";
import { type Headcount, headcountText } from "./office-scene/scene-filters";
import {
  COMMON_KEY,
  SERVICE_TARGETS,
  type ServiceKey,
  type ServiceTarget,
} from "./office-scene/services";

type Props = {
  /** Team currently framed, or null. */
  activeKey: ServiceKey | null;
  /** Building currently framed, by its index in BUILDINGS, or null. */
  selectedBuilding: number | null;
  headcounts: Record<TeamKey, Headcount>;
  /** What to say of a team with nobody to show: it depends on the reader's rights. */
  emptyText: string;
  onSelect: (target: ServiceTarget) => void;
  onSelectBuilding: (index: number) => void;
  onOverview: () => void;
};

/**
 * Where to look: the whole site, one building, or one team. Each button moves
 * the camera, and a team also narrows the counters and the presence list.
 */
export function OfficeServiceNav({
  activeKey,
  selectedBuilding,
  headcounts,
  emptyText,
  onSelect,
  onSelectBuilding,
  onOverview,
}: Props) {
  const isOverview = activeKey === null && selectedBuilding === null;

  return (
    <nav
      aria-label="Bâtiment et équipe"
      className="flex flex-wrap items-center gap-1.5"
    >
      <span aria-hidden="true" className="w-14 text-sm text-muted-foreground">
        Aller à
      </span>
      <OfficeToolButton pressed={isOverview} onClick={onOverview}>
        <LayoutGrid aria-hidden="true" className="size-4" />
        Vue d'ensemble
      </OfficeToolButton>
      {BUILDINGS.map((building, index) => (
        <OfficeToolButton
          key={building.name}
          pressed={activeKey === null && selectedBuilding === index}
          onClick={() => onSelectBuilding(index)}
        >
          <Building aria-hidden="true" className="size-4" />
          {building.name}
        </OfficeToolButton>
      ))}
      {SERVICE_TARGETS.map((target) => {
        const count =
          target.key === COMMON_KEY ? undefined : headcounts[target.key];
        // The group without a pole is no team: nothing to show when it is empty.
        if (target.pole === null && count?.total === 0) return null;
        const text = count && headcountText(count, emptyText);
        return (
          <OfficeToolButton
            key={target.key}
            pressed={activeKey === target.key}
            title={text}
            onClick={() => onSelect(target)}
          >
            {target.label}
            {count && count.total > 0 && (
              <span aria-hidden="true" className="tabular-nums">
                {count.unknown === count.total ? "?" : count.present}/
                {count.total}
              </span>
            )}
            {text && <span className="sr-only">, {text}</span>}
          </OfficeToolButton>
        );
      })}
    </nav>
  );
}
