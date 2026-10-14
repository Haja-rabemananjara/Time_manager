import { ArrowRightIcon, ClockIcon } from "lucide-react";
import { Link } from "react-router-dom";

import { useNow } from "@/features/auth/hooks/use-now";
import { getCurrentUser } from "@/features/auth/token-storage";

/** Temporary home page inside the app layout, until the dashboard exists. */
export function HomePage() {
  const user = getCurrentUser();
  const canManage = user?.role === "manager" || user?.role === "admin";
  const now = useNow();
  const hour = now.getHours();
  const greeting = hour >= 18 || hour < 5 ? "Bonsoir" : "Bonjour";
  const date = now.toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">{greeting}</h1>
        <p className="mt-1 text-sm text-muted-foreground first-letter:uppercase">
          {date}
        </p>
      </header>

      <section className="rounded-xl border border-border bg-card p-8 text-center shadow-soft">
        <span className="mx-auto flex size-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <ClockIcon className="size-5" aria-hidden />
        </span>
        <h2 className="mt-4 text-base font-semibold">
          Votre tableau de bord arrive bientôt
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
          Vous pourrez y pointer vos arrivées et départs et suivre votre temps
          de travail de la semaine.
        </p>
        {canManage && (
          <Link
            to="/manager"
            className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
          >
            Accéder à l'espace manager
            <ArrowRightIcon className="size-4" aria-hidden />
          </Link>
        )}
      </section>
    </div>
  );
}
