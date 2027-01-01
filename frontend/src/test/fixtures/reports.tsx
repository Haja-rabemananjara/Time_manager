import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { vi } from "vitest";

import type { GlobalReport } from "@/features/reports/types";
import { apiFetch } from "@/lib/api-client";

export const mockedFetch = vi.mocked(apiFetch);

export const REPORT: GlobalReport = {
  target: "user:u1",
  date_from: "2026-10-01",
  date_to: "2026-10-22",
  compare: "previous",
  compare_from: "2026-09-09",
  compare_to: "2026-09-30",
  kpis: [
    {
      key: "punctuality",
      label: "Taux de ponctualité",
      value: 94,
      unit: "%",
      previous: 90,
      trend: "up",
    },
    {
      key: "added_later",
      label: "Indicateur ajouté côté back",
      value: 3,
      unit: "j",
      previous: null,
      trend: "flat",
    },
  ],
};

export function respond(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
}

/** A fresh cache per render: no test inherits another one's team. */
export const renderWithQuery = (ui: ReactNode) =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      {ui}
    </QueryClientProvider>,
  );

export const lucas = {
  id: "u2",
  email: "l@pb.fr",
  first_name: "Lucas",
  last_name: "Martin",
  pole: "it",
};

const EMPTY_PAGE = { count: 0, next: null, previous: null, results: [] };

/**
 * A manager's backend: one team with Lucas in it, empty lists elsewhere and
 * REPORT for the rest. `route` answers some addresses first, if it wants.
 */
export function managerBackend(
  route?: (url: string) => Promise<Response> | undefined,
) {
  mockedFetch.mockImplementation((path) => {
    const url = String(path);
    const answer = route?.(url);
    if (answer) return answer;
    if (url.startsWith("/v1/teams/")) {
      return respond({
        count: 1,
        next: null,
        previous: null,
        results: [{ id: "t1", name: "Support", manager: { id: "u1" } }],
      });
    }
    if (url.startsWith("/v1/reports/team/")) {
      return respond({
        team: { id: "t1", name: "Support" },
        date_from: "",
        date_to: "",
        daily_avg: 0,
        weekly_avg: 0,
        per_member: [
          {
            user: lucas,
            total_hours: 40,
            daily_avg: 0,
            weekly_avg: 0,
            late_count: 0,
            due_hours: 35,
            gap_hours: 5,
            weeks: [{ week_start: "2026-10-05", hours: 40 }],
            planned_slots: [{ weekday: 0, on_site: 2, remote: 0 }],
          },
        ],
      });
    }
    if (
      ["/v1/contracts/", "/v1/absences/", "/v1/schedules/", "/v1/users/"].some(
        (prefix) => url.startsWith(prefix),
      )
    ) {
      return respond(EMPTY_PAGE);
    }
    return respond(REPORT);
  });
}
