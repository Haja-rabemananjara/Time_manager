import { PencilIcon, SearchIcon } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { teamLabel } from "@/lib/team-label";

import { TeamError } from "../api";
import {
  avatarTone,
  formatHours,
  personInitials,
  personName,
  teamInitials,
} from "../format";
import { useMembers, useRemoveMember, useWeeklyHours } from "../hooks";
import type { Team } from "../types";
import { AddMemberPicker } from "./AddMemberPicker";
import { DeleteTeamDialog } from "./DeleteTeamDialog";

type Props = { team: Team; isAdmin: boolean; onDeleted: () => void };

/** Selected team: details, members, and the actions allowed to the viewer. */
export function TeamPanel({ team, isAdmin, onDeleted }: Props) {
  const members = useMembers(team.id);
  const weeklyHours = useWeeklyHours();
  const remove = useRemoveMember();
  const [query, setQuery] = useState("");
  const [leaving, setLeaving] = useState<{ id: string; name: string } | null>(
    null,
  );

  const rows = members.data ?? [];
  const hoursOf = (userId: string) => weeklyHours.data?.get(userId);
  const teamHours = rows.reduce(
    (sum, { user }) => sum + (hoursOf(user.id) ?? 0),
    0,
  );
  const search = query.trim().toLowerCase();
  const visible = search
    ? rows.filter(({ user }) =>
        `${personName(user)} ${user.email}`.toLowerCase().includes(search),
      )
    : rows;

  const removeMember = (userId: string, name: string) =>
    remove.mutate(
      { teamId: team.id, userId },
      {
        onSuccess: () => {
          setLeaving(null);
          toast.success(`${name} ne fait plus partie de l'équipe`);
        },
        onError: (error) =>
          toast.error(
            error instanceof TeamError
              ? error.message
              : "Le retrait a échoué. Réessayez.",
          ),
      },
    );

  const figures = [
    {
      label: "Manager",
      value: team.manager ? personName(team.manager) : "Aucun",
    },
    { label: "Membres", value: String(team.member_count) },
    {
      label: "Heures / sem.",
      value: teamHours ? formatHours(teamHours) : "Non renseigné",
    },
  ];

  return (
    <aside
      aria-label={teamLabel(team.name)}
      className="min-w-0 rounded-xl border border-border bg-card p-5 shadow-soft sm:p-6 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col"
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary text-sm font-semibold text-primary-foreground"
        >
          {teamInitials(team.name)}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-xl font-semibold tracking-tight">
            {team.name}
          </h2>
          {team.description && (
            <p className="truncate text-sm text-muted-foreground">
              {team.description}
            </p>
          )}
        </div>
        <Button asChild variant="outline" size="sm" className="shrink-0">
          <Link to={`/equipes/${team.id}/modifier`}>
            <PencilIcon aria-hidden />
            Modifier
          </Link>
        </Button>
      </div>

      <dl className="mt-5 grid grid-cols-3 border-y border-border py-4 text-sm">
        {figures.map((figure, index) => (
          <div
            key={figure.label}
            className={cn(
              "min-w-0 px-3 first:pl-0",
              index > 0 && "border-l border-border",
            )}
          >
            <dt className="text-xs text-muted-foreground">{figure.label}</dt>
            <dd className="mt-1 truncate font-medium tabular-nums">
              {figure.value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-4 flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={`Chercher parmi ${rows.length} membres`}
            aria-label="Chercher un membre de l'équipe"
            className="pl-9"
          />
        </div>
        <AddMemberPicker
          teamId={team.id}
          memberIds={rows.map(({ user }) => user.id)}
        />
      </div>

      {/* Seule cette zone défile : tout ce qui précède reste fixe. */}
      <div className="mt-2 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain">
        {members.isLoading && <Skeleton className="mt-2 h-40" />}
        {members.isError && (
          <p role="alert" className="mt-4 text-sm">
            Les membres n'ont pas pu être chargés.
          </p>
        )}
        {members.isSuccess && rows.length === 0 && (
          <p className="mt-6 text-center text-sm text-muted-foreground">
            Aucun membre pour le moment.
          </p>
        )}

        <ul className="divide-y divide-border">
          {visible.map(({ user }) => {
            const name = personName(user);
            const hours = hoursOf(user.id);
            return (
              <li key={user.id} className="flex items-center gap-3 py-3">
                <span
                  aria-hidden
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                    avatarTone(user.id),
                  )}
                >
                  {personInitials(user)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{name}</span>
                    {user.id === team.manager?.id && (
                      <span className="shrink-0 rounded-md bg-foreground px-1.5 py-0.5 text-[11px] font-medium text-background">
                        Manager
                      </span>
                    )}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {hours !== undefined && `${formatHours(hours)} · `}
                    {user.email}
                  </span>
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="shrink-0 text-muted-foreground"
                  disabled={remove.isPending}
                  onClick={() => setLeaving({ id: user.id, name })}
                  aria-label={`Retirer ${name} de l'équipe`}
                >
                  Retirer
                </Button>
              </li>
            );
          })}
        </ul>
      </div>

      <ConfirmDialog
        open={leaving !== null}
        onOpenChange={(open) => !open && setLeaving(null)}
        title={`Retirer ${leaving?.name ?? ""} de l'équipe ?`}
        description={`${leaving?.name ?? ""} ne fera plus partie de « ${team.name} ». Vous pourrez l'ajouter à nouveau plus tard.`}
        confirmLabel="Retirer"
        destructive
        isPending={remove.isPending}
        onConfirm={() => leaving && removeMember(leaving.id, leaving.name)}
      />

      {isAdmin && (
        <div className="mt-4 flex justify-end border-t border-border pt-4">
          <DeleteTeamDialog team={team} onDeleted={onDeleted} />
        </div>
      )}
    </aside>
  );
}
