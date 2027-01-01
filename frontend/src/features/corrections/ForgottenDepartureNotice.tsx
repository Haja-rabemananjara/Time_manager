import { useState } from "react";

import { Notice } from "@/components/shared/Notice";
import { Button } from "@/components/ui/button";
import { MAX_CORRECTION_DAYS } from "@/features/clocks/analysis";
import { useClocksToFix } from "@/features/clocks/hooks";
import type { OpenClock } from "@/features/dashboard/hooks/use-clock";
import { formatInstant, formatTime } from "@/lib/day";

import { CorrectionDialog } from "./CorrectionDialog";
import { usePendingCorrections } from "./hooks";

const MAX_AGE_MS = MAX_CORRECTION_DAYS * 86_400_000;

const dayOf = (clock: OpenClock) =>
  formatInstant(clock.clock_in, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

/** "2 autres départs sont à déclarer ensuite.", or nothing. */
function othersText(count: number) {
  if (count === 0) return "";
  return count === 1
    ? " Un autre départ est à déclarer ensuite."
    : ` ${count} autres départs sont à déclarer ensuite.`;
}

/**
 * Stays on the home page until every forgotten departure is declared: nobody
 * has to open the notifications to learn that hours are missing.
 */
export function ForgottenDepartureNotice({ now }: Readonly<{ now: Date }>) {
  const clocks = useClocksToFix();
  const requests = usePendingCorrections("mine");
  const [declaring, setDeclaring] = useState<OpenClock | null>(null);

  // Wait for the requests: a departure already declared must not flash here.
  const ready = clocks.data && !requests.isPending;
  const waiting = new Set(requests.data?.map((item) => item.original_clock));
  const toDeclare = (ready ? clocks.data : []).filter(
    (clock) =>
      clock.clock_out === null &&
      !waiting.has(clock.id) &&
      now.getTime() - new Date(clock.clock_in).getTime() < MAX_AGE_MS,
  );
  const [latest, ...others] = toDeclare;

  return (
    <>
      {latest && (
        <Notice tone="warning" title="Départ non pointé">
          <p>
            Votre pointage du {dayOf(latest)}, commencé à{" "}
            {formatTime(latest.clock_in)}, est resté ouvert. Ces heures seront
            comptées une fois votre départ déclaré et validé.
            {othersText(others.length)}
          </p>
          <Button
            size="sm"
            className="mt-2"
            onClick={() => setDeclaring(latest)}
          >
            Déclarer mon départ
          </Button>
        </Notice>
      )}
      {declaring && (
        <CorrectionDialog
          clock={{
            id: declaring.id,
            clockIn: declaring.clock_in,
            clockOut: null,
          }}
          onClose={() => setDeclaring(null)}
        />
      )}
    </>
  );
}
