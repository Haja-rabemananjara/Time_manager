import { vi } from "vitest";

import type { LeaveRequest } from "@/features/leaves/types";
import { apiFetch } from "@/lib/api-client";

export const mockedFetch = vi.mocked(apiFetch);

export const json = (body: unknown, status = 200) =>
  new Response(status === 204 ? null : JSON.stringify(body), { status });

export const refused = (message: string, status = 409) =>
  json({ error: { code: "leave_conflict", message } }, status);

export const LEAVE: LeaveRequest = {
  id: "l1",
  requester: {
    id: "u1",
    email: "lea@demo.test",
    first_name: "Léa",
    last_name: "Martin",
  },
  reviewer: null,
  absence: null,
  type: "paid_leave",
  start_date: "2099-01-07",
  end_date: "2099-01-09",
  status: "pending",
  created_at: "2026-12-16T08:00:00Z",
  decided_at: null,
  decision_comment: "",
};

/** The list answers with `leaves`; anything written answers with `answer`. */
export function serve(leaves: LeaveRequest[], answer = json(LEAVE)) {
  mockedFetch.mockImplementation(async (_path, init) =>
    init?.method ? answer : json({ next: null, results: leaves }),
  );
}

/** What was sent to the server, reading aside. */
export const writes = () =>
  mockedFetch.mock.calls
    .filter(([, init]) => init?.method)
    .map(([path, init]) => [
      init?.method,
      path,
      init?.body ? JSON.parse(String(init.body)) : undefined,
    ]);
