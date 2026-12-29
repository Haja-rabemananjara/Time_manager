import { Trash2Icon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Button } from "@/components/ui/button";

import { TeamError } from "../api";
import { useDeleteTeam } from "../hooks";
import type { Team } from "../types";

type Props = { team: Team; onDeleted: () => void };

/** Asks for confirmation, then deletes the team (admins only). */
export function DeleteTeamDialog({ team, onDeleted }: Props) {
  const remove = useDeleteTeam();
  const [open, setOpen] = useState(false);

  const confirm = () =>
    remove.mutate(team.id, {
      onSuccess: () => {
        setOpen(false);
        toast.success("Équipe supprimée");
        onDeleted();
      },
      onError: (error) =>
        toast.error(
          error instanceof TeamError
            ? error.message
            : "La suppression a échoué. Réessayez.",
        ),
    });

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="text-destructive hover:text-destructive"
        onClick={() => setOpen(true)}
      >
        <Trash2Icon aria-hidden />
        Supprimer l'équipe
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Supprimer « ${team.name} » ?`}
        description="Retirez d'abord tous les membres de l'équipe. Les comptes ne sont pas supprimés, seulement l'équipe."
        confirmLabel="Supprimer"
        destructive
        isPending={remove.isPending}
        onConfirm={confirm}
      />
    </>
  );
}
