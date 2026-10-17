import { UsersRoundIcon } from "lucide-react";

/** Temporary manager area, reserved to managers and admins (see App.tsx). */
export function ManagerPage() {
  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Mon équipe</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Espace réservé aux managers et administrateurs.
        </p>
      </header>
      <section className="rounded-xl border border-border bg-card p-8 text-center shadow-soft">
        <span className="mx-auto flex size-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <UsersRoundIcon className="size-5" aria-hidden />
        </span>
        <h2 className="mt-4 text-base font-semibold">
          Le suivi de votre équipe arrive bientôt
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
          Présences du jour, heures de la semaine et rapports seront regroupés
          ici.
        </p>
      </section>
    </div>
  );
}
