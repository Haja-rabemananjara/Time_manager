import { Trash2Icon } from "lucide-react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

import { TeamError } from "../api";
import { useDeleteTeam } from "../hooks";
import type { Team } from "../types";

type Props = { team: Team; onDeleted: () => void };

/** Asks for confirmation, then deletes the team (admins only). */
export function DeleteTeamDialog({ team, onDeleted }: Props) {
  const remove = useDeleteTeam();

  const confirm = () =>
    remove.mutate(team.id, {
      onSuccess: () => {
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
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="text-destructive hover:text-destructive"
        >
          <Trash2Icon aria-hidden />
          Supprimer l'équipe
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Supprimer « {team.name} » ?</AlertDialogTitle>
          <AlertDialogDescription>
            Retirez d'abord tous les membres de l'équipe. Les comptes ne sont
            pas supprimés, seulement l'équipe.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Annuler</AlertDialogCancel>
          <AlertDialogAction onClick={confirm}>Supprimer</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
