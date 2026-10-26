import {
  ChevronLeftIcon,
  ChevronRightIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  SearchIcon,
  UserCheckIcon,
  UserXIcon,
  UsersIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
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
import { ROLE_LABELS, type Role } from "@/features/auth/jwt";
import { getCurrentUser } from "@/features/auth/token-storage";

import { SortableHead } from "./components/SortableHead";
import { UserFormDialog } from "./components/UserFormDialog";
import { useUserActions } from "./hooks/use-user-actions";
import { useUsers } from "./hooks/use-users";
import type { UserFormValues } from "./schemas";
import {
  DEFAULT_SORT,
  nextSort,
  sortUsers,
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

function StatTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: number;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-soft sm:p-5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Users list with creation, edition and deactivation (issue #42). */
export function UsersPage() {
  const actor = getCurrentUser();
  const isAdmin = actor?.role === "admin";
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [sort, setSort] = useState<Sort>(DEFAULT_SORT);
  const { state, reload } = useUsers(page, toOrdering(sort));
  const actions = useUserActions();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [toToggle, setToToggle] = useState<User | null>(null);

  const loaded = useMemo(
    () => (state.status === "ready" ? state.page.results : []),
    [state],
  );

  const users = useMemo(() => {
    const query = search.trim().toLowerCase();
    const matching = loaded.filter(
      (user) =>
        (roleFilter === "all" || user.role === roleFilter) &&
        (!query ||
          `${fullName(user)} ${user.email}`.toLowerCase().includes(query)),
    );
    return sortUsers(matching, sort);
  }, [loaded, search, roleFilter, sort]);

  const roleCounts = useMemo(() => {
    const counts: Record<RoleFilter, number> = {
      all: loaded.length,
      admin: 0,
      manager: 0,
      employee: 0,
    };
    for (const user of loaded) counts[user.role] += 1;
    return counts;
  }, [loaded]);

  const activeCount = loaded.filter((user) => user.is_active).length;
  const isFiltered = Boolean(search.trim()) || roleFilter !== "all";
  // Counters cover the loaded page only (25 accounts at most).
  const partial =
    state.status === "ready" && state.page.count > loaded.length
      ? "Sur cette page"
      : undefined;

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
      const { email: _email, ...changes } = details;
      void _email;
      if (!isAdmin) delete (changes as Partial<UserFormValues>).role;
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

  async function confirmToggle() {
    if (!toToggle) return;
    try {
      if (toToggle.is_active) {
        await actions.deactivateUser(toToggle.id);
        toast.success(`${fullName(toToggle)} a été désactivé.`);
      } else {
        await actions.reactivateUser(toToggle.id);
        toast.success(`${fullName(toToggle)} a été réactivé.`);
      }
      reload();
    } catch {
      toast.error("L'action n'a pas abouti. Réessayez.");
    } finally {
      setToToggle(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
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
        <Button onClick={openCreate}>
          <PlusIcon aria-hidden />
          Ajouter un utilisateur
        </Button>
      </header>

      {state.status === "ready" && (
        <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <StatTile label="Utilisateurs" value={state.page.count} />
          <StatTile label="Actifs" value={activeCount} hint={partial} />
          <StatTile
            label="Comptes désactivés"
            value={loaded.length - activeCount}
            hint={partial}
          />
          <StatTile
            label="Managers"
            value={roleCounts.manager}
            hint={partial}
          />
        </div>
      )}

      <section className="rounded-xl border border-border bg-card shadow-soft">
        <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center">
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
              onChange={(event) => setSearch(event.target.value)}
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
                    onClick={() => setRoleFilter(value)}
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
                ? "Essayez un autre nom, une autre adresse e-mail ou un autre rôle."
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
            <TableHeader>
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
                        className="hidden size-9 shrink-0 items-center justify-center rounded-full bg-muted sm:flex text-xs font-semibold text-muted-foreground"
                      >
                        {userInitials(user)}
                      </span>
                      <div className="max-w-[11rem] min-w-0 sm:max-w-none">
                        <p className="truncate font-medium">{fullName(user)}</p>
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

        {state.status === "ready" && users.length > 0 && (
          <nav
            aria-label="Pagination"
            className="flex items-center justify-end gap-2 border-t border-border p-3"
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

      <ConfirmDialog
        open={Boolean(toToggle)}
        onOpenChange={(open) => !open && setToToggle(null)}
        title={
          toToggle?.is_active
            ? `Désactiver ${toToggle ? fullName(toToggle) : ""} ?`
            : `Réactiver ${toToggle ? fullName(toToggle) : ""} ?`
        }
        description={
          toToggle?.is_active
            ? "Cette personne ne pourra plus se connecter. Ses pointages sont conservés et vous pourrez réactiver le compte à tout moment."
            : "Cette personne pourra de nouveau se connecter avec ses identifiants."
        }
        confirmLabel={toToggle?.is_active ? "Désactiver" : "Réactiver"}
        destructive={toToggle?.is_active}
        onConfirm={confirmToggle}
        isPending={actions.isPending}
      />
    </div>
  );
}
