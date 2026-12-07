import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";

import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser } from "@/features/auth/token-storage";

import { TeamError } from "../api";
import { TeamForm } from "../components/TeamForm";
import { personName } from "../format";
import { useCreateTeam, useTeam, useUpdateTeam, useUsers } from "../hooks";
import type { TeamFormValues } from "../schema";

const LEADER_ROLES = new Set(["manager", "admin"]);

/** Creates a team (admins) or edits one (admins and the team's manager). */
export default function TeamFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isAdmin = getCurrentUser()?.role === "admin";
  const team = useTeam(id);
  const users = useUsers();
  const create = useCreateTeam();
  const update = useUpdateTeam();

  const managers = (users.data ?? []).filter(
    (user) => user.is_active && LEADER_ROLES.has(user.role),
  );
  const back = () => navigate(isAdmin ? "/equipes" : "/manager?vue=gestion");

  const save = (values: TeamFormValues) => {
    const request = id
      ? update.mutateAsync({ id, ...values })
      : create.mutateAsync(values);
    request
      .then(() => {
        toast.success(id ? "Équipe modifiée" : "Équipe créée");
        back();
      })
      .catch((error: unknown) =>
        toast.error(
          error instanceof TeamError
            ? error.message
            : "L'enregistrement a échoué. Réessayez.",
        ),
      );
  };

  let content;
  if (id && team.isLoading) {
    content = <Skeleton className="h-56 rounded-xl" />;
  } else if (id && (team.isError || !team.data)) {
    content = (
      <p role="alert" className="text-sm">
        Cette équipe n'a pas pu être chargée.
      </p>
    );
  } else {
    const current = team.data;
    content = (
      <TeamForm
        managers={managers}
        canChooseManager={isAdmin}
        managerName={current?.manager ? personName(current.manager) : undefined}
        defaultValues={
          current && {
            name: current.name,
            description: current.description,
            manager_id: current.manager?.id ?? "",
          }
        }
        submitting={create.isPending || update.isPending}
        onSubmit={save}
        onCancel={back}
      />
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <header className="mb-6">
        <p className="text-sm text-muted-foreground">Gestion / Équipes</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">
          {id ? "Modifier l'équipe" : "Nouvelle équipe"}
        </h1>
      </header>
      <section className="rounded-xl border border-border bg-card p-5 shadow-soft sm:p-6">
        {content}
      </section>
    </div>
  );
}
