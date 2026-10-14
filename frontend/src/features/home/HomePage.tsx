import { ArrowRightIcon, LogOutIcon } from "lucide-react";
import { Link } from "react-router-dom";

import primebankLogo from "@/assets/primebank-logo.webp";
import { Button } from "@/components/ui/button";
import { useLogout } from "@/features/auth/hooks/use-logout";
import { useNow } from "@/features/auth/hooks/use-now";
import { ROLE_LABELS } from "@/features/auth/jwt";
import { getCurrentUser } from "@/features/auth/token-storage";

/** Temporary landing page after login, until the dashboard exists. */
export function HomePage() {
  const { logout, isPending } = useLogout();
  const user = getCurrentUser();
  const canManage = user?.role === "manager" || user?.role === "admin";
  const now = useNow();
  const hour = now.getHours();
  const greeting = hour >= 18 || hour < 5 ? "Bonsoir" : "Bonjour";
  const date = now.toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <div className="flex min-h-svh flex-col bg-background">
      <header className="flex items-center justify-between border-b border-border bg-surface-alt px-6 py-4 sm:px-10">
        <div className="flex items-center gap-3">
          <img src={primebankLogo} alt="" className="size-10 rounded-xl" />
          <div className="leading-tight">
            <p className="text-sm font-semibold">PrimeBank</p>
            <p className="text-xs text-muted-foreground">Time Manager</p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          {user && (
            <div className="hidden text-right leading-tight sm:block">
              <p className="text-sm font-medium">{user.email}</p>
              <p className="text-xs text-muted-foreground">
                {ROLE_LABELS[user.role]}
              </p>
            </div>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={logout}
            disabled={isPending}
          >
            <LogOutIcon aria-hidden />
            {isPending ? "Déconnexion…" : "Se déconnecter"}
          </Button>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-6 py-12">
        <div className="w-full max-w-md text-center">
          <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            {date}
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">
            {greeting}, vous êtes connecté.
          </h1>
          <p className="mt-4 text-muted-foreground">
            Votre tableau de bord arrive bientôt. Vous pourrez y pointer vos
            arrivées et départs et suivre votre temps de travail.
          </p>
          <div className="mt-8 rounded-xl border border-border bg-primary-soft px-5 py-4 text-sm text-primary">
            Page temporaire, en attendant le tableau de bord.
          </div>
          {canManage && (
            <Link
              to="/manager"
              className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
            >
              Accéder à l'espace manager
              <ArrowRightIcon className="size-4" aria-hidden />
            </Link>
          )}
        </div>
      </main>
    </div>
  );
}
