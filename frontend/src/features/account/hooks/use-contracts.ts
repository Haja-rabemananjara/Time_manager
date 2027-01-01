import { useQuery } from "@tanstack/react-query";

import { fetchAll } from "@/features/planning/api";
import type { Day } from "@/lib/day";

export type Contract = {
  id: string;
  weekly_hours: string;
  start_date: Day;
  end_date: Day | null;
};

/** Every contract of the person, the ended ones too (GET /v1/contracts/). */
export const useContracts = (userId: string) =>
  useQuery({
    queryKey: ["contracts", userId],
    queryFn: () => fetchAll<Contract>("/v1/contracts/", { user: userId }),
  });

/** The open contract first, otherwise the most recent one. */
export const currentContract = (contracts: Contract[]) =>
  contracts.find((item) => item.end_date === null) ?? contracts[0] ?? null;

/** The day the person joined the company, null without any contract. */
export const firstDay = (contracts: Contract[]): Day | null =>
  contracts
    .map((item) => item.start_date)
    .sort((a, b) => a.localeCompare(b))[0] ?? null;
