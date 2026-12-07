import { Input } from "@/components/ui/input";

import { ACTION_LABELS, type AuditFilters } from "../types";
import { ActorPicker } from "./ActorPicker";

type Props = {
  filters: AuditFilters;
  actorLabel: string;
  rangeInvalid: boolean;
  onActor: (id: string, label: string) => void;
  onChange: (changes: Partial<AuditFilters>) => void;
};

const FIELD = "flex flex-col gap-1 text-sm text-muted-foreground";

export function AuditFilterBar({
  filters,
  actorLabel,
  rangeInvalid,
  onActor,
  onChange,
}: Props) {
  return (
    <form
      aria-label="Filtres du journal d'audit"
      className="flex flex-wrap items-end gap-3 border-b border-border p-4"
      onSubmit={(event) => event.preventDefault()}
    >
      <div className={FIELD}>
        <span>Acteur</span>
        <ActorPicker
          value={filters.actor}
          label={actorLabel}
          onChange={onActor}
        />
      </div>
      <label className={FIELD}>
        Type d'action
        <select
          value={filters.action}
          onChange={(event) => onChange({ action: event.target.value })}
          className="h-9 w-56 rounded-md border border-input bg-card px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">Toutes les actions</option>
          {Object.entries(ACTION_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className={FIELD}>
        Du
        <Input
          type="date"
          value={filters.from}
          max={filters.to || undefined}
          onChange={(event) => onChange({ from: event.target.value })}
          className="w-40"
        />
      </label>
      <label className={FIELD}>
        Au
        <Input
          type="date"
          value={filters.to}
          min={filters.from || undefined}
          aria-invalid={rangeInvalid || undefined}
          onChange={(event) => onChange({ to: event.target.value })}
          className="w-40"
        />
      </label>
      {rangeInvalid && (
        <p role="alert" className="basis-full text-sm text-danger">
          La date de fin doit être le même jour ou après la date de début.
        </p>
      )}
    </form>
  );
}
