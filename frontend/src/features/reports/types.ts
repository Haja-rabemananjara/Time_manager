export interface GlobalReport {
  period: { from: string; to: string }; // dates ISO "YYYY-MM-DD"
  avgDailyHours: number;                // ex: 7.7 (en heures décimales)
  avgWeeklyHours: number;               // ex: 38.5
  lateRate: number;                     // entre 0 et 1 (0.08 = 8 %)
  previous?: {                          // même période d'avant, si le backend la fournit
    avgDailyHours?: number;
    avgWeeklyHours?: number;
    lateRate?: number;
  };
}
