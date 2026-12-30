import { PendingRequests } from "@/features/manager/components/PendingRequests";
import type { Schedule } from "@/features/planning/types";
import { formatDay } from "@/lib/day";

type PersonRequestsProps = {
  /** Waiting remote-work requests of one person. */
  requests: Schedule[];
  /** Whether the signed-in user may answer them (see scene-rights.ts). */
  canDecide: boolean;
};

/**
 * Waiting requests in the sheet of a person. Whoever may decide gets the same
 * buttons as on the manager page; the others only read that it is waiting.
 */
export function PersonRequests({ requests, canDecide }: PersonRequestsProps) {
  if (requests.length === 0) return null;
  const days = [...new Set(requests.map((request) => request.date))].sort(
    (a, b) => a.localeCompare(b),
  );

  return (
    <section aria-labelledby="employee-requests-title" className="space-y-2">
      <h3 id="employee-requests-title" className="text-sm font-semibold">
        Demandes de télétravail
      </h3>
      {canDecide ? (
        <PendingRequests requests={requests} />
      ) : (
        <>
          <p className="text-sm">En attente d'une décision :</p>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {days.map((date) => (
              <li key={date}>
                {formatDay(date, {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                })}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
