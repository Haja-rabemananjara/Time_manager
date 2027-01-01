import { getCurrentUser } from "@/features/auth/token-storage";

import { usePendingCorrections } from "./hooks";
import { PendingCorrections } from "./PendingCorrections";

/**
 * A person without a manager sends their requests to the admins, who have no
 * manager page: the admin home shows them, only while some are waiting.
 */
export function AdminCorrections() {
  return getCurrentUser()?.role === "admin" ? <Waiting /> : null;
}

function Waiting() {
  const { data } = usePendingCorrections("team");
  if (!data?.length) return null;
  return (
    <section
      aria-labelledby="admin-corrections"
      className="rounded-xl border border-border bg-card p-6 shadow-soft"
    >
      <h2 id="admin-corrections" className="text-base font-semibold">
        Pointages à corriger
      </h2>
      <p className="mt-1 mb-4 text-sm text-muted-foreground">
        Demandes des personnes sans manager et des équipes que vous dirigez.
      </p>
      <PendingCorrections />
    </section>
  );
}
