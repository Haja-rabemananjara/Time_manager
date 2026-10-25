import { ABSENCE_LABELS, type AbsenceType } from "@/features/planning/types";
import { cn } from "@/lib/utils";

import type { AbsenceReason } from "../breakdown";

const TONES = [
  "bg-primary",
  "bg-warning",
  "bg-danger",
  "bg-muted-foreground",
  "bg-success",
];

const label = (type: string) =>
  ABSENCE_LABELS[type as AbsenceType] ?? "Absence";

/** Absence days per reason: one stacked bar, then the detail. */
export function AbsenceReasons({ reasons }: { reasons: AbsenceReason[] }) {
  if (reasons.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Aucune absence sur la période.
      </p>
    );
  }
  const summary = reasons
    .map(
      (reason) => `${label(reason.type)} ${Math.round(reason.share * 100)} %`,
    )
    .join(", ");
  return (
    <div>
      <div
        role="img"
        aria-label={`Répartition des absences : ${summary}`}
        className="flex h-3 gap-0.5 overflow-hidden rounded-full"
      >
        {reasons.map((reason, index) => (
          <span
            key={reason.type}
            className={TONES[index % TONES.length]}
            style={{ width: `${reason.share * 100}%` }}
          />
        ))}
      </div>
      <ul className="mt-5 space-y-3 text-sm">
        {reasons.map((reason, index) => (
          <li key={reason.type} className="flex items-center gap-3">
            <span
              aria-hidden
              className={cn(
                "size-2.5 shrink-0 rounded-sm",
                TONES[index % TONES.length],
              )}
            />
            <span className="min-w-0 flex-1 truncate">
              {label(reason.type)}
            </span>
            <span className="tabular-nums">{reason.days} j</span>
            <span className="w-12 text-right text-muted-foreground tabular-nums">
              {Math.round(reason.share * 100)} %
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
