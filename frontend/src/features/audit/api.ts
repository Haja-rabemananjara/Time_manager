import type { User } from "@/features/users/types";
import { apiFetch } from "@/lib/api-client";

import { PAGE_SIZE, type AuditFilters, type AuditPage } from "./types";

/**
 * One page of the audit log. Filters and paging are applied by the server,
 * which always returns the newest line first (ties broken by id, so pages
 * never overlap).
 */
export async function getAuditLogs(
  filters: AuditFilters,
  page: number,
): Promise<AuditPage> {
  const query = new URLSearchParams({
    page: String(page),
    page_size: String(PAGE_SIZE),
  });
  for (const key of ["actor", "action", "from", "to"] as const) {
    if (filters[key]) query.set(key, filters[key]);
  }
  const response = await apiFetch(`/v1/audit?${query}`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as AuditPage;
}

/** Accounts matching a name or an e-mail, to pick the actor filter. */
export async function searchActors(term: string): Promise<User[]> {
  const query = new URLSearchParams({ page_size: "8" });
  if (term) query.set("search", term);
  const response = await apiFetch(`/v1/users/?${query}`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return ((await response.json()) as { results: User[] }).results;
}
