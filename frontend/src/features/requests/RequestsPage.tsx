import { HouseIcon } from "lucide-react";

import { getCurrentUser } from "@/features/auth/token-storage";
import { MyLeaves } from "@/features/leaves/MyLeaves";

import { MyRemoteRequests } from "./components/MyRemoteRequests";
import { RemoteRequestForm } from "./components/RemoteRequestForm";

/** Leave and remote-work requests in one place, outside the Planning. */
export function RequestsPage() {
  const userId = getCurrentUser()?.user_id ?? "";

  return (
    <div className="mx-auto max-w-6xl">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Mes demandes</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Demandez un congé ou une journée de télétravail, puis suivez la
          réponse de votre manager.
        </p>
      </header>

      <MyLeaves />

      <section
        aria-labelledby="my-remote"
        className="mt-5 rounded-xl border border-border bg-card p-5 shadow-soft"
      >
        <div className="mb-4 flex items-start gap-3">
          <span
            aria-hidden
            className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
          >
            <HouseIcon className="size-5" />
          </span>
          <div>
            <h2 id="my-remote" className="text-base font-semibold">
              Mes demandes de télétravail
            </h2>
            <p className="text-sm text-muted-foreground">
              Une journée à distance, soumise à l'accord de votre manager.
            </p>
          </div>
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <RemoteRequestForm userId={userId} />
          <MyRemoteRequests userId={userId} />
        </div>
      </section>
    </div>
  );
}
