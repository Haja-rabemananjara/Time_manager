import { apiFetch } from "@/lib/api-client";

import type { SlotInput } from "./types";

type Page<T> = { next: string | null; results: T[] };

/** The backend never sends more than 100 rows per page. */
const PAGE_SIZE = 100;
/** Safety net: a week never needs more than this many pages. */
const MAX_PAGES = 20;

/** Reads every page of a paginated list (?page=1, 2, ...) and returns all rows. */
export async function fetchAll<T>(
  path: string,
  params: Record<string, string> = {},
): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const query = new URLSearchParams({
      ...params,
      page: String(page),
      page_size: String(PAGE_SIZE),
    });
    const response = await apiFetch(`${path}?${query}`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = (await response.json()) as Page<T>;
    rows.push(...data.results);
    if (!data.next) break;
  }
  return rows;
}

/** Error with a message the page can show as it is. */
export class SlotError extends Error {}

/** Message for a failed request, read from the house envelope { error: { message } }. */
async function errorFor(response: Response): Promise<SlotError> {
  if (response.status === 403) {
    return new SlotError("Vous ne pouvez pas planifier cette personne.");
  }
  if (response.status === 409) {
    return new SlotError(
      "Ce créneau chevauche un autre créneau de la même journée.",
    );
  }
  if (response.status === 400) {
    const data = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    return new SlotError(
      data?.error?.message ?? "Certains champs sont à corriger.",
    );
  }
  return new SlotError("Le serveur n'a pas pu enregistrer. Réessayez.");
}

async function send(path: string, method: string, body?: unknown) {
  const response = await apiFetch(path, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw await errorFor(response);
}

export const createSlot = (input: SlotInput) =>
  send("/v1/schedules/", "POST", input);

export const updateSlot = (id: string, input: Partial<SlotInput>) =>
  send(`/v1/schedules/${id}/`, "PATCH", input);

export const deleteSlot = (id: string) =>
  send(`/v1/schedules/${id}/`, "DELETE");
