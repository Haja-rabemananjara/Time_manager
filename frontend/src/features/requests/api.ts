import { apiFetch } from "@/lib/api-client";
import { fetchAll } from "@/features/planning/api";
import type { Schedule } from "@/features/planning/types";

/** Error whose message can be shown as it is. */
export class RequestError extends Error {}

async function errorFor(response: Response, fallback: string) {
  const body = (await response.json().catch(() => null)) as {
    error?: { message?: string };
    detail?: string;
  } | null;
  return new RequestError(body?.error?.message ?? body?.detail ?? fallback);
}

async function send<T>(
  path: string,
  method: string,
  fallback: string,
  body?: unknown,
) {
  const response = await apiFetch(path, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw await errorFor(response, fallback);
  return (response.status === 204 ? null : await response.json()) as T;
}

/** The viewer's slots over a window: their remote requests are among them. */
export const getMySlots = (userId: string, from: string, to: string) =>
  fetchAll<Schedule>("/v1/schedules/", {
    user: userId,
    date_from: from,
    date_to: to,
  });

export type RemoteInput = {
  userId: string;
  date: string;
  start: string;
  end: string;
};

/**
 * Asks for a remote day. A day already planned at the office keeps its
 * hours and becomes a request; an empty day becomes a new remote slot.
 */
export async function requestRemoteDay({
  userId,
  date,
  start,
  end,
}: RemoteInput) {
  const slots = await getMySlots(userId, date, date);
  if (slots.some((slot) => slot.work_mode === "remote")) {
    throw new RequestError("Ce jour est déjà en télétravail ou demandé.");
  }
  const office = slots.find(
    (slot) => slot.type === "work" && slot.work_mode === "office",
  );
  if (office) {
    return send<Schedule>(
      `/v1/schedules/${office.id}/remote-request/`,
      "POST",
      "La demande n'a pas pu être envoyée. Réessayez.",
    );
  }
  if (slots.length > 0) {
    throw new RequestError("Ce jour n'est pas un jour de travail.");
  }
  return send<Schedule>(
    "/v1/schedules/",
    "POST",
    "La demande n'a pas pu être envoyée. Réessayez.",
    {
      user_id: userId,
      date,
      planned_start: start,
      planned_end: end,
      type: "work",
      work_mode: "remote",
    },
  );
}

export const cancelRemoteDay = (slotId: string) =>
  send<Schedule | null>(
    `/v1/schedules/${slotId}/remote-request/`,
    "DELETE",
    "La demande n'a pas pu être retirée. Réessayez.",
  );
