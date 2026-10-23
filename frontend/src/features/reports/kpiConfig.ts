import type { KpiStatus } from '../../components/shared/KpiCard';
import type { GlobalReport } from './types';

export type KpiId = 'avgDailyHours' | 'avgWeeklyHours' | 'lateRate';

export interface KpiDef {
  id: KpiId & keyof GlobalReport;
  label: string;
  description: string;
  higherIsBetter: boolean;
  format: (v: number) => string;
  formatDelta: (v: number) => string;
  status: (v: number) => KpiStatus;
}

/** Seuils métier : à valider avec le contrat de travail et le droit applicable. */
export const THRESHOLDS = {
  dailyHours: { warning: 8, critical: 10 },
  weeklyHours: { warning: 40, critical: 48 },
  lateRate: { warning: 0.05, critical: 0.15 },
} as const;

/** 7.7 -> "7h42". On arrondit en minutes d'abord pour éviter "7h60". */
export function formatHours(hours: number): string {
  const totalMinutes = Math.round(hours * 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${h}h${String(m).padStart(2, '0')}`;
}

/** 0.082 -> "8,2 %". Arrondi explicite avec toFixed. */
export function formatPercent(ratio: number): string {
  return `${(ratio * 100).toFixed(1).replace('.', ',')} %`;
}


export function formatPercentPoints(ratioDelta: number): string {
  return `${(ratioDelta * 100).toFixed(1).replace('.', ',')} points`;
}

function statusFrom(v: number, t: { warning: number; critical: number }): KpiStatus {
  if (v > t.critical) return 'critical';
  if (v > t.warning) return 'warning';
  return 'good';
}

export const KPI_DEFS: KpiDef[] = [
  {
    id: 'avgDailyHours',
    label: 'Heures moyennes / jour',
    description: 'Moyenne sur les jours travaillés de la période.',
    higherIsBetter: false,
    format: formatHours,
    formatDelta: formatHours,
    status: (v) => statusFrom(v, THRESHOLDS.dailyHours),
  },
  {
    id: 'avgWeeklyHours',
    label: 'Heures moyennes / semaine',
    description: 'À comparer au plafond légal et au contrat.',
    higherIsBetter: false,
    format: formatHours,
    formatDelta: formatHours,
    status: (v) => statusFrom(v, THRESHOLDS.weeklyHours),
  },
  {
    id: 'lateRate',
    label: 'Taux de retards',
    description: "Part des arrivées après l'heure prévue.",
    higherIsBetter: false,
    format: formatPercent,
    formatDelta: formatPercentPoints,
    status: (v) => statusFrom(v, THRESHOLDS.lateRate),
  },
];