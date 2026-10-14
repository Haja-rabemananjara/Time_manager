import { ArrowLeftIcon } from "lucide-react";
import { Link } from "react-router-dom";

/** Temporary manager area, reserved to managers and admins (see App.tsx). */
export function ManagerPage() {
  return (
    <main className="flex min-h-svh items-center justify-center bg-background px-6 py-12">
      <div className="w-full max-w-md text-center">
        <h1 className="text-3xl font-bold tracking-tight">Espace manager</h1>
        <p className="mt-4 text-muted-foreground">
          Le suivi de votre équipe et les rapports arrivent bientôt.
        </p>
        <Link
          to="/accueil"
          className="mt-8 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
        >
          <ArrowLeftIcon className="size-4" aria-hidden />
          Retour à l'accueil
        </Link>
      </div>
    </main>
  );
}
