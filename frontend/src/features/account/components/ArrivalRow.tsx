import { Skeleton } from "@/components/ui/skeleton";
import type { User } from "@/features/users/types";
import { dayOf, formatDay } from "@/lib/day";

import { firstDay, useContracts } from "../hooks/use-contracts";

/**
 * The day the person joined the company. An account can be opened much later:
 * its date is shown only without a contract, and says what it is.
 */
export function ArrivalRow({ me }: Readonly<{ me: User }>) {
  const { data, isPending } = useContracts(me.id);
  const arrival = firstDay(data ?? []);
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">
        {arrival || isPending ? "Arrivée" : "Compte créé"}
      </dt>
      <dd className="font-medium">
        {isPending ? (
          <Skeleton className="h-5 w-24" />
        ) : (
          formatDay(arrival ?? dayOf(me.date_joined), {
            day: "numeric",
            month: "long",
            year: "numeric",
          })
        )}
      </dd>
    </div>
  );
}
