import { LeaveDecisions } from "@/features/leaves/PendingLeaves";
import { periodOf } from "@/features/leaves/labels";
import type { LeaveRequest } from "@/features/leaves/types";
import { PendingRequests } from "@/features/manager/components/PendingRequests";
import { ABSENCE_LABELS, type Schedule } from "@/features/planning/types";
import { formatDay } from "@/lib/day";

type PersonRequestsProps = {
  /** Waiting remote-work requests of one person. */
  requests: Schedule[];
  /** Waiting leave requests of the same person. */
  leaves: LeaveRequest[];
  /** Whether the signed-in user may answer them (see scene-rights.ts). */
  canDecide: boolean;
};

/**
 * Waiting requests in the sheet of a person. Whoever may decide gets the same
 * buttons as on the manager page; the others only read that it is waiting.
 */
export function PersonRequests({
  requests,
  leaves,
  canDecide,
}: PersonRequestsProps) {
  const days = [...new Set(requests.map((request) => request.date))].sort(
    (a, b) => a.localeCompare(b),
  );

  return (
    <>
      {requests.length > 0 && (
        <section aria-labelledby="employee-remote-title" className="space-y-2">
          <h3 id="employee-remote-title" className="text-sm font-semibold">
            Demandes de télétravail
          </h3>
          {canDecide ? (
            <PendingRequests requests={requests} />
          ) : (
            <WaitingList
              lines={days.map((date) =>
                formatDay(date, {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                }),
              )}
            />
          )}
        </section>
      )}
      {leaves.length > 0 && (
        <section aria-labelledby="employee-leaves-title" className="space-y-2">
          <h3 id="employee-leaves-title" className="text-sm font-semibold">
            Demandes de congé
          </h3>
          {canDecide ? (
            <LeaveDecisions leaves={leaves} />
          ) : (
            <WaitingList
              lines={leaves.map(
                (leave) => `${ABSENCE_LABELS[leave.type]}, ${periodOf(leave)}`,
              )}
            />
          )}
        </section>
      )}
    </>
  );
}

function WaitingList({ lines }: { lines: string[] }) {
  return (
    <>
      <p className="text-sm">En attente d'une décision :</p>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </>
  );
}
