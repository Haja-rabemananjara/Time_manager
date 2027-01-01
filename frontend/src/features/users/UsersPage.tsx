import { PresenceDot } from "@/components/shared/PresenceDot";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  SearchIcon,
  UserCheckIcon,
  UserXIcon,
  UsersIcon,
  UploadIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { usePersonalData } from "@/features/account/hooks/use-personal-data";
import { ROLE_LABELS, type Role } from "@/features/auth/jwt";
import { getCurrentUser } from "@/features/auth/token-storage";
import { DeactivateUserDialog } from "./components/DeactivateUserDialog";
import { ImportUsersDialog } from "./components/ImportUsersDialog";
import { SortableHead } from "./components/SortableHead";
import { UserFormDialog } from "./components/UserFormDialog";
import { ApiError, useUserActions } from "./hooks/use-user-actions";
import { useUsers } from "./hooks/use-users";
import type { UserFormValues } from "./schemas";
import {
  DEFAULT_SORT,
  nextSort,
  toOrdering,
  type Sort,
  type SortKey,
} from "./sorting";
import {
  PAGE_SIZE,
  POLE_LABELS,
  fullName,
  userInitials,
  type User,
} from "./types";

type RoleFilter = Role | "all";

const ROLE_FILTERS: { value: RoleFilter; label: string }[] = [
  { value: "all", label: "Tous" },
  { value: "admin", label: "Admins" },
  { value: "manager", label: "Managers" },
  { value: "employee", label: "Employés" },
];

function StatTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-soft sm:p-5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

/** Users list with creation, edition and deactivation (issue #42). */
export function UsersPage() {
  const actor = getCurrentUser();
  const isAdmin = actor?.role === "admin";
  const only = useSearchParams()[0].get("compte");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [sort, setSort] = useState<Sort>(DEFAULT_SORT);
  const { state, reload } = useUsers(
    page,
    toOrdering(sort),
    search,
    roleFilter,
    only,
  );
  const actions = useUserActions();
  const personalData = usePersonalData();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [toToggle, setToToggle] = useState<User | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const loaded = useMemo(
    () => (state.status === "ready" ? state.page.results : []),
    [state],
  );

  const users = loaded;

  const counts = state.status === "ready" ? state.page.counts : null;
  const byRole = counts?.by_role;
  const roleCounts: Record<RoleFilter, number> = {
    all: byRole ? byRole.admin + byRole.manager + byRole.employee : 0,
    admin: byRole?.admin ?? 0,
    manager: byRole?.manager ?? 0,
    employee: byRole?.employee ?? 0,
  };

  const isFiltered =
    Boolean(only) || Boolean(search.trim()) || roleFilter !== "all";
  const noResultHint = only
    ? "Ce compte n'existe pas ou n'existe plus."
    : "Essayez un autre nom, une autre adresse e-mail ou un autre rôle.";

  function narrow(apply: () => void) {
    apply();
    setPage(1);
  }

  function changeSort(column: SortKey) {
    setSort((current) => nextSort(current, column));
    setPage(1);
  }

  const pageCount =
    state.status === "ready"
      ? Math.max(1, Math.ceil(state.page.count / PAGE_SIZE))
      : 1;

  function openCreate() {
    setEditing(null);
    setFormOpen(true);
  }

  function openEdit(user: User) {
    setEditing(user);
    setFormOpen(true);
  }

  async function saveUser(values: UserFormValues) {
    const { password, ...details } = values;
    if (editing) {
      const changes: Partial<UserFormValues> = { ...details };
      if (!isAdmin) {
        delete changes.email;
        delete changes.role;
      }
      await actions.updateUser(editing.id, changes);
      toast.success(`${values.first_name} ${values.last_name} a été modifié.`);
    } else {
      const payload = password ? { ...details, password } : details;
      await actions.createUser(
        isAdmin ? payload : { ...payload, role: "employee" },
      );
      toast.success(`${values.first_name} ${values.last_name} a été ajouté.`);
    }
    reload();
  }

  async function confirmReactivation() {
    if (!toToggle) return;
    try {
      await actions.reactivateUser(toToggle.id);
      toast.success(`${fullName(toToggle)} a été réactivé.`);
      reload();
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "L'action n'a pas abouti. Réessayez.",
      );
    } finally {
      setToToggle(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl lg:flex lg:h-[calc(100dvh-7rem)] lg:min-h-[40rem] lg:flex-col">
      <header className="mb-6 flex shrink-0 flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">
            Gestion des accès et des équipes
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">
            Utilisateurs
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {isAdmin
              ? "Tous les comptes PrimeBank."
              : "Vous et les membres actifs de vos équipes."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isAdmin && (
            <Button variant="outline" onClick={() => setImportOpen(true)}>
              <UploadIcon aria-hidden />
              Importer un CSV
            </Button>
          )}
          <Button onClick={openCreate}>
            <PlusIcon aria-hidden />
            Ajouter un utilisateur
          </Button>
        </div>
      </header>

      {/* Zone bleue n°1 : les 4 cartes, toujours visibles. */}
      {counts && (
        <div className="mb-6 grid shrink-0 grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <StatTile label="Utilisateurs" value={counts.total} />
          <StatTile label="Actifs" value={counts.active} />
          <StatTile label="Comptes désactivés" value={counts.inactive} />
          <StatTile label="Managers" value={counts.by_role.manager} />
        </div>
      )}

      <section className="rounded-xl border border-border bg-card shadow-soft lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
        {/* Zone bleue n°2 : recherche et filtres, toujours visibles. */}
        {only ? (
          <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-border p-4">
            <p className="mr-auto text-sm text-muted-foreground">
              Un seul compte est affiché, ouvert depuis un lien.
            </p>
            <Button asChild variant="outline" size="sm">
              <Link to="/utilisateurs">Voir tous les comptes</Link>
            </Button>
          </div>
        ) : (
          <div className="flex shrink-0 flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center">
            <div className="relative w-full lg:max-w-xs">
              <SearchIcon
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                type="search"
                aria-label="Rechercher par nom ou e-mail"
                placeholder="Rechercher par nom ou e-mail"
                className="pl-9"
                value={search}
                onChange={(event) =>
                  narrow(() => setSearch(event.target.value))
                }
              />
            </div>
            {state.status === "ready" && (
              <div
                role="group"
                aria-label="Filtrer par rôle"
                className="flex flex-wrap gap-2 lg:ml-auto"
              >
                {ROLE_FILTERS.map(({ value, label }) => {
                  const selected = roleFilter === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => narrow(() => setRoleFilter(value))}
                      className={
                        selected
                          ? "inline-flex h-8 items-center gap-1.5 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring bg-foreground px-3 text-sm font-medium text-background"
                          : "inline-flex h-8 items-center gap-1.5 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring border border-border bg-card px-3 text-sm text-foreground hover:bg-surface-alt"
                      }
                    >
                      {label}
                      <span
                        className={
                          selected
                            ? "text-xs tabular-nums opacity-70"
                            : "text-xs tabular-nums text-muted-foreground"
                        }
                      >
                        {roleCounts[value]}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
        {/* Seule cette zone défile ; les titres de colonnes restent collés en haut. */}
        <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain lg:[&>div]:overflow-visible">
          {state.status === "loading" && (
            <div
              className="space-y-3 p-4"
              aria-busy="true"
              aria-label="Chargement"
            >
              {Array.from({ length: 5 }, (_, index) => (
                <Skeleton key={index} className="h-10 w-full" />
              ))}
            </div>
          )}

          {state.status === "error" && (
            <div className="flex flex-col items-center px-6 py-14 text-center">
              <span className="flex size-10 items-center justify-center rounded-full bg-danger-soft text-danger">
                <UserXIcon className="size-5" aria-hidden />
              </span>
              <p className="mt-3 font-medium">
                La liste n'a pas pu être chargée.
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Vérifiez votre connexion, puis réessayez.
              </p>
              <Button variant="outline" className="mt-4" onClick={reload}>
                <RefreshCwIcon aria-hidden />
                Réessayer
              </Button>
            </div>
          )}

          {state.status === "ready" && users.length === 0 && (
            <div className="flex flex-col items-center px-6 py-14 text-center">
              <span className="flex size-10 items-center justify-center rounded-full bg-primary-soft text-primary">
                <UsersIcon className="size-5" aria-hidden />
              </span>
              <p className="mt-3 font-medium">
                {isFiltered
                  ? "Aucun résultat"
                  : "Aucun utilisateur pour l'instant"}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {isFiltered
                  ? noResultHint
                  : "Ajoutez un premier collaborateur pour commencer."}
              </p>
              {!isFiltered && (
                <Button className="mt-4" onClick={openCreate}>
                  <PlusIcon aria-hidden />
                  Ajouter un utilisateur
                </Button>
              )}
            </div>
          )}

          {state.status === "ready" && users.length > 0 && (
            <Table>
              <TableHeader className="sticky top-0 z-10 bg-card">
                <TableRow>
                  <SortableHead
                    label="Nom"
                    column="last_name"
                    sort={sort}
                    onSort={changeSort}
                    className="pl-4"
                  />
                  <SortableHead
                    label="Rôle"
                    column="role"
                    sort={sort}
                    onSort={changeSort}
                    className="hidden md:table-cell"
                  />
                  <SortableHead
                    label="Département"
                    column="pole"
                    sort={sort}
                    onSort={changeSort}
                    className="hidden lg:table-cell"
                  />
                  <SortableHead
                    label="Statut"
                    column="is_active"
                    sort={sort}
                    onSort={changeSort}
                  />
                  <TableHead className="w-12 pr-4">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((user) => (
                  <TableRow key={user.id} className="hover:bg-surface-alt">
                    <TableCell className="pl-4">
                      <div className="flex items-center gap-3">
                        <span
                          aria-hidden
                          className="relative hidden size-9 shrink-0 items-center justify-center rounded-full bg-muted sm:flex text-xs font-semibold text-muted-foreground"
                        >
                          {userInitials(user)}
                          <PresenceDot userId={user.id} />
                        </span>
                        <div className="max-w-[11rem] min-w-0 sm:max-w-none">
                          <p className="truncate font-medium">
                            {fullName(user)}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {user.email}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground md:table-cell">
                      {ROLE_LABELS[user.role]}
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground lg:table-cell">
                      {user.pole ? POLE_LABELS[user.pole] : "Aucun"}
                    </TableCell>
                    <TableCell>
                      {user.is_active ? (
                        <Badge className="bg-success-soft text-success">
                          Actif
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="text-muted-foreground"
                        >
                          Désactivé
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="pr-4 text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Actions pour ${fullName(user)}`}
                          >
                            <MoreHorizontalIcon aria-hidden />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">
                          <DropdownMenuItem onSelect={() => openEdit(user)}>
                            <PencilIcon aria-hidden />
                            Modifier
                          </DropdownMenuItem>
                          {isAdmin && (
                            <DropdownMenuItem
                              disabled={personalData.isPending}
                              onSelect={() =>
                                void personalData.download(user.id)
                              }
                            >
                              <DownloadIcon aria-hidden />
                              Exporter les données
                            </DropdownMenuItem>
                          )}
                          {isAdmin && user.id !== actor?.user_id && (
                            <DropdownMenuItem
                              onSelect={() => setToToggle(user)}
                              className={
                                user.is_active ? "text-danger" : undefined
                              }
                            >
                              {user.is_active ? (
                                <UserXIcon aria-hidden />
                              ) : (
                                <UserCheckIcon aria-hidden />
                              )}
                              {user.is_active ? "Désactiver" : "Réactiver"}
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>

        {state.status === "ready" && users.length > 0 && (
          <nav
            aria-label="Pagination"
            className="flex shrink-0 items-center justify-end gap-2 border-t border-border p-3"
          >
            <p className="mr-auto text-sm text-muted-foreground">
              {users.length} utilisateur{users.length > 1 ? "s" : ""} affiché
              {users.length > 1 ? "s" : ""} sur {state.page.count}
              {pageCount > 1 && ` · page ${page} sur ${pageCount}`}
            </p>
            <Button
              variant="outline"
              size="icon"
              aria-label="Page précédente"
              disabled={page <= 1}
              onClick={() => setPage((value) => value - 1)}
            >
              <ChevronLeftIcon aria-hidden />
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Page suivante"
              disabled={page >= pageCount}
              onClick={() => setPage((value) => value + 1)}
            >
              <ChevronRightIcon aria-hidden />
            </Button>
          </nav>
        )}
      </section>

      {actor && (
        <UserFormDialog
          open={formOpen}
          onOpenChange={setFormOpen}
          user={editing}
          actorRole={actor.role}
          onSubmit={saveUser}
          isPending={actions.isPending}
        />
      )}

      {isAdmin && (
        <ImportUsersDialog
          open={importOpen}
          onOpenChange={setImportOpen}
          onImported={reload}
        />
      )}

      {toToggle?.is_active && (
        <DeactivateUserDialog
          user={toToggle}
          onClose={() => setToToggle(null)}
          onDone={reload}
        />
      )}
      {toToggle && !toToggle.is_active && (
        <ConfirmDialog
          open
          onOpenChange={() => setToToggle(null)}
          title={`Réactiver ${fullName(toToggle)} ?`}
          description="Cette personne pourra de nouveau se connecter avec ses identifiants."
          confirmLabel="Réactiver"
          onConfirm={confirmReactivation}
          isPending={actions.isPending}
        />
      )}
    </div>
  );
}
