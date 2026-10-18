import {
  CalendarDaysIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  RefreshCwIcon,
  SearchIcon,
  UsersRoundIcon,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { fr } from "react-day-picker/locale";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useNow } from "@/features/auth/hooks/use-now";
import { getCurrentUser } from "@/features/auth/token-storage";
import { formatMinutes, isoWeek, toDateKey } from "@/features/dashboard/format";

import { createSlot, deleteSlot, updateSlot } from "./api";
import { PersonalWeek } from "./components/PersonalWeek";
import { SlotDialog, type SlotTarget } from "./components/SlotDialog";
import { TeamWeek } from "./components/TeamWeek";
import { useTeam } from "./hooks/use-team";
import { useWeekPlanning } from "./hooks/use-week-planning";
import type { SlotFormValues } from "./schemas";
import { personName, type Person, type Schedule } from "./types";
import {
  addDays,
  plannedMinutes,
  startOfWeek,
  weekDays,
  weekRangeLabel,
} from "./week";

type View = "me" | "team";

/**
 * ui/tabs styles the active tab with data-active, but Radix sets
 * data-state="active": without this, no tab looks selected.
 */
const TAB =
  "px-3 data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm";

function Loading() {
  return (
    <div
      className="grid gap-3 p-4 md:grid-cols-7"
      aria-busy="true"
      aria-label="Chargement du planning"
    >
      {Array.from({ length: 7 }, (_, index) => (
        <Skeleton key={index} className="h-24 w-full md:h-48" />
      ))}
    </div>
  );
}

function Failed({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <p className="font-medium">Le planning n'a pas pu être chargé.</p>
      <p className="mt-1 text-sm text-muted-foreground">
        Vérifiez votre connexion, puis réessayez.
      </p>
      <Button variant="outline" className="mt-4" onClick={onRetry}>
        <RefreshCwIcon aria-hidden />
        Réessayer
      </Button>
    </div>
  );
}

function Empty({
  icon,
  title,
  text,
}: {
  icon: ReactNode;
  title: string;
  text: string;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <span className="flex size-10 items-center justify-center rounded-full bg-primary-soft text-primary">
        {icon}
      </span>
      <p className="mt-3 font-medium">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{text}</p>
    </div>
  );
}

/** Weekly planning: everyone sees their week, managers and admins also plan others (issue #69). */
export function PlanningPage() {
  const viewer = getCurrentUser();
  const role = viewer?.role ?? "employee";
  const viewerId = viewer?.user_id;
  const canPlan = role === "manager" || role === "admin";

  const now = useNow(60_000);
  const [monday, setMonday] = useState(() => startOfWeek(new Date()));
  const [view, setView] = useState<View>("me");
  const [search, setSearch] = useState("");
  const [target, setTarget] = useState<SlotTarget | null>(null);
  const [toDelete, setToDelete] = useState<Schedule | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const showTeam = canPlan && view === "team";
  const days = useMemo(() => weekDays(monday), [monday]);
  // "me": only the viewer's slots. "team": everyone the viewer may see.
  const week = useWeekPlanning(monday, showTeam ? undefined : viewerId);
  const team = useTeam(showTeam, viewerId);

  const isCurrentWeek = toDateKey(monday) === toDateKey(startOfWeek(now));
  const chipViewer = { id: viewerId, role };

  const people = useMemo(() => {
    if (team.state.status !== "ready") return [];
    const query = search.trim().toLowerCase();
    if (!query) return team.state.people;
    return team.state.people.filter((person) =>
      `${personName(person)} ${person.email}`.toLowerCase().includes(query),
    );
  }, [team.state, search]);

  function openCreate(person: Person, day: Date) {
    setTarget({ kind: "create", person, date: toDateKey(day) });
  }

  function openCreateForMe(day: Date) {
    if (!viewerId || !viewer) return;
    setTarget({
      kind: "create",
      person: {
        id: viewerId,
        email: viewer.email,
        first_name: "",
        last_name: "",
      },
      date: toDateKey(day),
    });
  }

  async function saveSlot(values: SlotFormValues) {
    if (!target) return;
    setIsPending(true);
    try {
      if (target.kind === "edit") {
        await updateSlot(target.slot.id, values);
        toast.success("Le créneau a été modifié.");
      } else {
        await createSlot({ ...values, user_id: target.person.id });
        const name = personName(target.person);
        toast.success(
          name ? `Créneau ajouté pour ${name}.` : "Créneau ajouté.",
        );
      }
      week.reload();
    } finally {
      setIsPending(false);
    }
  }

  async function confirmDelete() {
    if (!toDelete) return;
    setIsPending(true);
    try {
      await deleteSlot(toDelete.id);
      toast.success("Le créneau a été supprimé.");
      setTarget(null);
      week.reload();
    } catch {
      toast.error("Le créneau n'a pas pu être supprimé. Réessayez.");
    } finally {
      setIsPending(false);
      setToDelete(null);
    }
  }

  const myMinutes =
    week.state.status === "ready" && !showTeam
      ? plannedMinutes(week.state.slots)
      : null;

  let body: ReactNode;
  if (
    week.state.status === "loading" ||
    (showTeam && team.state.status === "loading")
  ) {
    body = <Loading />;
  } else if (
    week.state.status === "error" ||
    (showTeam && team.state.status === "error")
  ) {
    body = (
      <Failed
        onRetry={() => {
          week.reload();
          if (showTeam) team.reload();
        }}
      />
    );
  } else if (week.state.status === "ready" && showTeam) {
    body =
      people.length === 0 ? (
        <Empty
          icon={<UsersRoundIcon className="size-5" aria-hidden />}
          title={search ? "Aucun résultat" : "Personne à planifier"}
          text={
            search
              ? "Essayez un autre nom ou une autre adresse e-mail."
              : "Les membres de vos équipes apparaîtront ici dès qu'ils y seront ajoutés."
          }
        />
      ) : (
        <TeamWeek
          days={days}
          today={now}
          people={people}
          slots={week.state.slots}
          absences={week.state.absences}
          viewer={chipViewer}
          onAdd={openCreate}
          onEdit={(slot) => setTarget({ kind: "edit", slot })}
        />
      );
  } else if (week.state.status === "ready") {
    // Only an admin may plan himself: a manager cannot (backend rule).
    const editable = role === "admin";
    body = (
      <PersonalWeek
        days={days}
        today={now}
        slots={week.state.slots}
        absences={week.state.absences}
        viewer={chipViewer}
        onAdd={editable ? openCreateForMe : undefined}
        onEdit={
          editable ? (slot) => setTarget({ kind: "edit", slot }) : undefined
        }
      />
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Planning</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {canPlan
              ? "Votre semaine et celle des personnes que vous planifiez."
              : "Vos horaires prévus pour la semaine."}
          </p>
        </div>
        {canPlan && (
          <Tabs value={view} onValueChange={(value) => setView(value as View)}>
            <TabsList aria-label="Vue du planning">
              <TabsTrigger value="me" className={TAB}>
                Ma semaine
              </TabsTrigger>
              <TabsTrigger value="team" className={TAB}>
                {role === "admin" ? "Collaborateurs" : "Mon équipe"}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        )}
      </header>

      <section className="rounded-xl border border-border bg-card shadow-soft">
        <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
          <Button
            variant="outline"
            size="sm"
            disabled={isCurrentWeek}
            onClick={() => setMonday(startOfWeek(new Date()))}
          >
            Aujourd'hui
          </Button>
          <div className="flex items-center">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Semaine précédente"
              onClick={() => setMonday((value) => addDays(value, -7))}
            >
              <ChevronLeftIcon aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Semaine suivante"
              onClick={() => setMonday((value) => addDays(value, 7))}
            >
              <ChevronRightIcon aria-hidden />
            </Button>
            <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Aller à une date"
                >
                  <CalendarDaysIcon aria-hidden />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  locale={fr}
                  weekStartsOn={1}
                  showWeekNumber
                  selected={monday}
                  defaultMonth={monday}
                  onSelect={(day) => {
                    if (!day) return;
                    setMonday(startOfWeek(day));
                    setPickerOpen(false);
                  }}
                />
              </PopoverContent>
            </Popover>
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold" aria-live="polite">
              Semaine {isoWeek(monday)}
            </h2>
            <p className="text-sm text-muted-foreground">
              {weekRangeLabel(monday)}
            </p>
          </div>

          {showTeam ? (
            <div className="relative w-full sm:ml-auto sm:w-64">
              <SearchIcon
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                type="search"
                aria-label="Rechercher une personne"
                placeholder="Rechercher une personne"
                className="pl-9"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          ) : (
            myMinutes !== null && (
              <p className="text-sm text-muted-foreground sm:ml-auto">
                Travail prévu :{" "}
                <span className="font-semibold text-foreground tabular-nums">
                  {formatMinutes(myMinutes)}
                </span>
              </p>
            )
          )}
        </div>

        {body}
      </section>

      <SlotDialog
        target={target}
        onOpenChange={(open) => !open && setTarget(null)}
        onSubmit={saveSlot}
        onDelete={setToDelete}
        isPending={isPending}
      />

      <ConfirmDialog
        open={Boolean(toDelete)}
        onOpenChange={(open) => !open && setToDelete(null)}
        title="Supprimer ce créneau ?"
        description={
          toDelete
            ? `Le créneau du ${new Date(`${toDelete.date}T00:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })} de ${personName(toDelete.user)} sera retiré du planning.`
            : ""
        }
        confirmLabel="Supprimer"
        destructive
        onConfirm={confirmDelete}
        isPending={isPending}
      />
    </div>
  );
}
