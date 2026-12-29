import type { KpiCardProps } from "@/components/shared/KpiCard";

import type { CompareKey } from "./period";

/** One item of `GET /v1/reports/global/`. */
export type Kpi = Omit<KpiCardProps, "comparison"> & {
  key: string;
  /** Value over the compared period, null without data. */
  previous: number | null;
};

export type GlobalReport = {
  /** `user:<id>` or `team:<id>`. */
  target: string;
  date_from: string;
  date_to: string;
  compare: CompareKey;
  compare_from: string;
  compare_to: string;
  kpis: Kpi[];
};
