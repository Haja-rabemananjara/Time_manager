import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import * as api from "./api";
import type { AuditFilters } from "./types";

export const auditKeys = {
  list: (filters: AuditFilters, page: number) =>
    ["audit", "list", filters, page] as const,
  actors: (term: string) => ["audit", "actors", term] as const,
};

/** Keeps the previous page on screen while the next one loads. */
export const useAuditLogs = (
  filters: AuditFilters,
  page: number,
  enabled = true,
) =>
  useQuery({
    queryKey: auditKeys.list(filters, page),
    queryFn: () => api.getAuditLogs(filters, page),
    placeholderData: keepPreviousData,
    enabled,
  });

export function useDebounced<T>(value: T, delay = 300): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

export const useActorSearch = (term: string, enabled: boolean) =>
  useQuery({
    queryKey: auditKeys.actors(term),
    queryFn: () => api.searchActors(term),
    enabled,
  });
