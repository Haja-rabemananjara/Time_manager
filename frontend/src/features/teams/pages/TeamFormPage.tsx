import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { useCreateTeam, useTeam, useUpdateTeam, useUsers } from "../hooks";
import { TeamForm } from "../components/TeamForm";

export default function TeamFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: users = [] } = useUsers();
  const { data: team, isLoading } = useTeam(id);
  const create = useCreateTeam();
  const update = useUpdateTeam();

  if (id && isLoading)
    return (
      <p aria-busy="true" className="p-6">
        Chargement…
      </p>
    );

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const save = (values: any) => {
    const mutation = id
      ? update.mutateAsync({ id, ...values })
      : create.mutateAsync(values);
    mutation
      .then(() => {
        toast.success("Équipe enregistrée");
        navigate("/teams");
      })
      .catch(() => toast.error("Échec de l'enregistrement"));
  };

  return (
    <main className="p-6">
      <h1 className="mb-6 text-2xl font-semibold">
        {id ? "Modifier l'équipe" : "Nouvelle équipe"}
      </h1>
      <TeamForm
        users={users}
        submitting={create.isPending || update.isPending}
        defaultValues={
          team && {
            name: team.name,
            description: team.description,
            managerId: team.manager.id,
            memberIds: team.members.map((m) => m.id),
          }
        }
        onSubmit={save}
        onCancel={() => navigate("/teams")}
      />
    </main>
  );
}
