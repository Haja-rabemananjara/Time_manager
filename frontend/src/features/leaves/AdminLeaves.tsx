import { getCurrentUser } from "@/features/auth/token-storage";

import { usePendingLeaves } from "./hooks";
import { PendingLeaves } from "./PendingLeaves";

/**
 * A person without a manager sends their requests to the admins, who have no
 * manager page: the admin home shows them, only while some are waiting.
 */
export function AdminLeaves() {
  return getCurrentUser()?.role === "admin" ? <Waiting /> : null;
}

function Waiting() {
  const { data } = usePendingLeaves();
  if (!data?.length) return null;
  return (
    <section
      aria-labelledby="admin-leaves"
      className="rounded-xl border border-border bg-card p-6 shadow-soft"
    >
      <h2 id="admin-leaves" className="text-base font-semibold">
        Demandes de congé
      </h2>
      <p className="mt-1 mb-4 text-sm text-muted-foreground">
        Demandes des personnes sans manager et des équipes que vous dirigez.
      </p>
      <PendingLeaves />
    </section>
  );
}
