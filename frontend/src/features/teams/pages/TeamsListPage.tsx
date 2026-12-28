import {
  ChevronLeftIcon,
  ChevronRightIcon,
  PlusIcon,
  SearchIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser } from "@/features/auth/token-storage";
import { cn } from "@/lib/utils";

import { TeamPanel } from "../components/TeamPanel";
import { personName, teamInitials } from "../format";
import { useTeams } from "../hooks";

const PAGE_SIZE = 15;

type Tab = "all" | "empty";

type Stat = { label: string; value: number; hint: string; alert?: boolean };

/** Figures strip: one card split in cells, as in the mockup. */
function StatStrip({ stats }: { stats: Stat[] }) {
  return (
    <dl className="mb-6 grid grid-cols-2 overflow-hidden rounded-xl border border-border bg-card shadow-soft lg:grid-cols-4">
      {stats.map((stat, index) => (
        <div
          key={stat.label}
          className={cn(
            "border-border p-4 sm:p-5",
            index % 2 === 1 && "border-l",
            index >= 2 && "border-t lg:border-t-0",
            index > 0 && "lg:border-l",
          )}
        >
          <dt className="text-sm text-muted-foreground">{stat.label}</dt>
          <dd className="mt-1 flex flex-wrap items-baseline gap-x-2">
            <span className="text-2xl font-semibold tabular-nums">
              {stat.value}
            </span>
            <span
              className={cn(
                "text-xs",
                stat.alert ? "text-danger" : "text-muted-foreground",
              )}
            >
              {stat.hint}
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Teams list with the selected team's details, after the Équipes mockup. */
type Props = { title?: string; breadcrumb?: string };

export default function TeamsListPage({
  title = "Équipes",
  breadcrumb = "Gestion / Équipes",
}: Props) {
  const { data: teams = [], isLoading, isError, refetch } = useTeams();
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");
  const linked = useSearchParams()[0].get("equipe");
  const [selectedId, setSelectedId] = useState<string | null>(linked);
  // Null until the person turns a page: the list opens on the selected team's.
  const [page, setPage] = useState<number | null>(null);
  const isAdmin = getCurrentUser()?.role === "admin";

  const emptyTeams = teams.filter((team) => team.member_count === 0);

  const visible = useMemo(() => {
    const source =
      tab === "empty" ? teams.filter((team) => team.member_count === 0) : teams;
    const search = query.trim().toLowerCase();
    if (!search) return source;
    return source.filter((team) =>
      [team.name, team.manager ? personName(team.manager) : ""].some((text) =>
        text.toLowerCase().includes(search),
      ),
    );
  }, [teams, tab, query]);

  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const position = visible.findIndex((team) => team.id === selectedId);
  const ownPage = Math.floor(Math.max(position, 0) / PAGE_SIZE);
  const currentPage = Math.min(page ?? ownPage, pageCount - 1);
  const rows = visible.slice(
    currentPage * PAGE_SIZE,
    (currentPage + 1) * PAGE_SIZE,
  );
  const selected =
    teams.find((team) => team.id === selectedId) ?? visible[0] ?? null;

  const assignments = teams.reduce((sum, team) => sum + team.member_count, 0);
  const stats: Stat[] = [
    { label: "Équipes", value: teams.length, hint: "au total" },
    {
      label: "Taille moyenne",
      value: teams.length ? Math.round(assignments / teams.length) : 0,
      hint: "personnes",
    },
    { label: "Affectations", value: assignments, hint: "membres au total" },
    {
      label: "Sans membre",
      value: emptyTeams.length,
      hint: "à composer",
      alert: emptyTeams.length > 0,
    },
  ];

  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: "all", label: "Équipes", count: teams.length },
    { key: "empty", label: "Sans membre", count: emptyTeams.length },
  ];

  const changeTab = (next: Tab) => {
    setTab(next);
    setPage(0);
  };

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">{breadcrumb}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">{title}</h1>
        </div>
        {isAdmin && (
          <Button asChild>
            <Link to="/equipes/nouvelle">
              <PlusIcon aria-hidden />
              Nouvelle équipe
            </Link>
          </Button>
        )}
      </header>

      {isLoading && <Skeleton className="h-64 rounded-xl" />}

      {isError && (
        <div
          role="alert"
          className="rounded-xl border border-border bg-card p-6 text-center shadow-soft"
        >
          <p className="text-sm">Les équipes n'ont pas pu être chargées.</p>
          <Button variant="outline" className="mt-4" onClick={() => refetch()}>
            Réessayer
          </Button>
        </div>
      )}

      {!isLoading && !isError && teams.length === 0 && (
        <div className="rounded-xl border border-border bg-card p-10 text-center shadow-soft">
          <p className="font-medium">Aucune équipe pour le moment</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {isAdmin
              ? "Créez la première équipe pour y rattacher des collaborateurs."
              : "Un administrateur doit vous attribuer une équipe."}
          </p>
        </div>
      )}

      {!isLoading && !isError && teams.length > 0 && (
        <>
          <StatStrip stats={stats} />

          {/* Grand écran : hauteur fixe, chaque colonne défile seule. */}
          <div className="grid grid-cols-1 items-start gap-4 lg:h-[calc(100dvh-7rem)] lg:min-h-[36rem] lg:grid-cols-[minmax(0,1fr)_420px] lg:grid-rows-[minmax(0,1fr)] lg:items-stretch">
            <section
              aria-label="Liste des équipes"
              className="min-w-0 overflow-hidden rounded-xl border border-border bg-card shadow-soft lg:flex lg:min-h-0 lg:flex-col"
            >
              <div className="flex gap-6 border-b border-border px-4">
                {tabs.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    aria-pressed={tab === item.key}
                    onClick={() => changeTab(item.key)}
                    className={cn(
                      "-mb-px flex items-center gap-2 border-b-2 py-3 text-sm transition-colors",
                      tab === item.key
                        ? "border-primary font-medium text-foreground"
                        : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {item.label}
                    <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums text-muted-foreground">
                      {item.count}
                    </span>
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3 p-4">
                <div className="relative flex-1">
                  <SearchIcon
                    aria-hidden
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                  />
                  <Input
                    type="search"
                    value={query}
                    onChange={(event) => {
                      setQuery(event.target.value);
                      setPage(0);
                    }}
                    placeholder="Équipe ou manager"
                    aria-label="Rechercher une équipe ou un manager"
                    className="pl-9"
                  />
                </div>
                <p className="shrink-0 text-sm text-muted-foreground">
                  {visible.length} équipe{visible.length > 1 ? "s" : ""}
                </p>
              </div>

              <div className="hidden grid-cols-[minmax(0,1fr)_11rem_5rem] gap-4 border-y border-border bg-muted/40 px-4 py-2.5 text-xs font-medium text-muted-foreground sm:grid">
                <span>Équipe</span>
                <span>Manager</span>
                <span className="text-right">Membres</span>
              </div>

              {/* Seule cette zone défile dans la colonne de gauche. */}
              <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain">
                <ul className="divide-y divide-border">
                  {rows.map((team) => {
                    const active = team.id === selected?.id;
                    const manager = team.manager
                      ? personName(team.manager)
                      : "Aucun manager";
                    return (
                      <li key={team.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedId(team.id)}
                          aria-pressed={active}
                          className={cn(
                            "flex w-full items-center gap-4 px-4 py-3 text-left transition-colors hover:bg-muted/50 sm:grid sm:grid-cols-[minmax(0,1fr)_11rem_5rem]",
                            active && "bg-primary-soft hover:bg-primary-soft",
                          )}
                        >
                          <span className="flex min-w-0 flex-1 items-center gap-3">
                            <span
                              aria-hidden
                              className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-xs font-semibold text-primary-foreground"
                            >
                              {teamInitials(team.name)}
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-medium">
                                {team.name}
                              </span>
                              <span className="block truncate text-xs text-muted-foreground">
                                <span className="sm:hidden">{manager}</span>
                                <span className="hidden sm:inline">
                                  {team.description}
                                </span>
                              </span>
                            </span>
                          </span>
                          <span className="hidden truncate text-sm sm:block">
                            {manager}
                          </span>
                          <span className="text-right text-sm tabular-nums">
                            {team.member_count}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>

                {visible.length === 0 && (
                  <p className="p-6 text-center text-sm text-muted-foreground">
                    {query
                      ? `Aucune équipe ne correspond à « ${query} ».`
                      : "Aucune équipe dans cette liste."}
                  </p>
                )}
              </div>

              {visible.length > 0 && (
                <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-3 text-sm text-muted-foreground">
                  <span>
                    {currentPage * PAGE_SIZE + 1} à{" "}
                    {Math.min((currentPage + 1) * PAGE_SIZE, visible.length)}{" "}
                    sur {visible.length}
                  </span>
                  <span className="flex items-center gap-1">
                    <Button
                      variant="outline"
                      size="icon-sm"
                      aria-label="Page précédente"
                      disabled={currentPage === 0}
                      onClick={() => setPage(currentPage - 1)}
                    >
                      <ChevronLeftIcon aria-hidden />
                    </Button>
                    <span className="px-2 tabular-nums">
                      {currentPage + 1} / {pageCount}
                    </span>
                    <Button
                      variant="outline"
                      size="icon-sm"
                      aria-label="Page suivante"
                      disabled={currentPage >= pageCount - 1}
                      onClick={() => setPage(currentPage + 1)}
                    >
                      <ChevronRightIcon aria-hidden />
                    </Button>
                  </span>
                </div>
              )}
            </section>

            {selected && (
              <div className="min-w-0 lg:flex lg:min-h-0 lg:flex-col">
                <TeamPanel
                  team={selected}
                  isAdmin={isAdmin}
                  onDeleted={() => setSelectedId(null)}
                />
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
