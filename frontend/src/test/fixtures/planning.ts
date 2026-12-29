import { vi } from "vitest";

import type { Role } from "@/features/auth/jwt";
import type { Absence, Schedule } from "@/features/planning/types";
import { apiFetch } from "@/lib/api-client";
import { fakeToken } from "@/test/fake-token";

/** The mocked apiFetch. Each test file still declares its own vi.mock call. */
export const mockedFetch = vi.mocked(apiFetch);

export const ana = {
  id: "u2",
  email: "ana@primebank.fr",
  first_name: "Ana",
  last_name: "Bello",
};

export const leo = {
  id: "u3",
  email: "leo@primebank.fr",
  first_name: "Léo",
  last_name: "Diallo",
};

export const slot: Schedule = {
  id: "s1",
  user: ana,
  date: "2026-10-19",
  planned_start: "09:00:00",
  planned_end: "17:00:00",
  type: "work",
  work_mode: "office",
  remote_status: "",
  created_by: "u1",
  created_at: "",
  updated_at: "",
};

export const absence: Absence = {
  id: "a1",
  user: ana,
  type: "paid_leave",
  start_date: "2026-10-21",
  end_date: "2026-10-21",
};

export const page = (results: unknown[]) =>
  new Response(JSON.stringify({ count: results.length, next: null, results }));

export const body = (value: unknown) => new Response(JSON.stringify(value));

export function signIn(role: Role, id = "u1") {
  sessionStorage.setItem(
    "tm.access",
    fakeToken(role, "lauren@primebank.fr", { user_id: id }),
  );
}
