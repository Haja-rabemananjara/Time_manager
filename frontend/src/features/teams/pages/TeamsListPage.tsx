import { Link } from "react-router-dom";
import { Plus, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useTeams } from "../hooks";
import { DeleteTeamDialog } from "../components/DeleteTeamDialog";

export default function TeamsListPage() {
  const { data: teams, isLoading, isError } = useTeams();

  return (
    <main className="space-y-6 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Équipes</h1>
        <Button asChild>
          <Link to="/teams/new">
            <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
            Nouvelle équipe
          </Link>
        </Button>
      </header>

      {isLoading && (
        <div aria-busy="true" className="space-y-2">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      )}
      {isError && (
        <Alert variant="destructive">
          <AlertDescription>
            Impossible de charger les équipes.
          </AlertDescription>
        </Alert>
      )}
      {teams?.length === 0 && (
        <p className="text-muted-foreground">
          Aucune équipe pour le moment. Créez la première.
        </p>
      )}

      {!!teams?.length && (
        <Table>
          <TableCaption className="sr-only">Liste des équipes</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Nom</TableHead>
              <TableHead scope="col">Manager</TableHead>
              <TableHead scope="col">Membres</TableHead>
              <TableHead scope="col">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {teams.map((t) => (
              <TableRow key={t.id}>
                <TableCell>
                  <div className="font-medium">{t.name}</div>
                  <div className="text-sm text-muted-foreground line-clamp-1">
                    {t.description}
                  </div>
                </TableCell>
                <TableCell>
                  <Badge>
                    <ShieldCheck className="mr-1 h-3 w-3" aria-hidden="true" />
                    {t.manager.firstName} {t.manager.lastName}
                  </Badge>
                </TableCell>
                <TableCell>{t.members.length}</TableCell>
                <TableCell className="space-x-2 text-right">
                  <Button asChild variant="outline" size="sm">
                    <Link
                      to={`/teams/${t.id}/edit`}
                      aria-label={`Modifier l'équipe ${t.name}`}
                    >
                      Modifier
                    </Link>
                  </Button>
                  <DeleteTeamDialog team={t} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </main>
  );
}
