import { Trash2 } from "lucide-react";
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
import { useDeleteTeam } from "../hooks";
import type { Team } from "../schema";

export function DeleteTeamDialog({ team }: { team: Team }) {
  const del = useDeleteTeam();

  const confirm = () =>
    del.mutate(team.id, {
      onSuccess: () => toast.success("Équipe supprimée"),
      onError: () => toast.error("Échec de la suppression"),
    });

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="destructive"
          size="sm"
          aria-label={`Supprimer l'équipe ${team.name}`}
        >
          <Trash2 className="mr-1 h-4 w-4" aria-hidden="true" />
          Supprimer
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Supprimer « {team.name} » ?</AlertDialogTitle>
          <AlertDialogDescription>
            Cette action est définitive. Les membres ne seront pas supprimés,
            seulement l'équipe.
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
