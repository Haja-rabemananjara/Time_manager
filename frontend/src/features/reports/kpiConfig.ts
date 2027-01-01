import type { KpiCardProps, KpiStatus } from "@/components/shared/KpiCard";

type KpiHints = Pick<KpiCardProps, "higherIsBetter" | "status" | "description">;

/** Business thresholds, to be confirmed with the employment contract and labour law. */
export const THRESHOLDS = {
  /** Punctuality in %: below `warning` needs a look, below `critical` is alarming. */
  punctuality: { warning: 95, critical: 85 },
} as const;

function statusBelow(
  value: number,
  limits: { warning: number; critical: number },
): KpiStatus {
  if (value < limits.critical) return "critical";
  if (value < limits.warning) return "warning";
  return "good";
}

const DESCRIPTIONS: Record<string, string> = {
  punctuality: "Arrivées au plus tard 10 minutes après l'heure prévue.",
  completeness: "Journées dont chaque pointage a une entrée et une sortie.",
  hours_balance: "Heures travaillées moins heures dues au contrat.",
  planning_compliance:
    "Heures planifiées faites sur le créneau prévu, hors absences et jusqu'à hier.",
};

/** Display hints for a KPI of `GET /v1/reports/global/`, keyed by its `key`. */
export function kpiHints(key: string, value: number | null): KpiHints {
  const hints: KpiHints = { description: DESCRIPTIONS[key] };
  if (key === "punctuality" && value !== null) {
    hints.status = statusBelow(value, THRESHOLDS.punctuality);
  }
  return hints;
}
