import type { KpiCardProps } from "@/components/shared/KpiCard";

/** One item of `GET /v1/reports/global/`. */
export type Kpi = KpiCardProps & { key: string };

export type GlobalReport = {
  /** `user:<id>` or `team:<id>`. */
  target: string;
  date_from: string;
  date_to: string;
  kpis: Kpi[];
};
