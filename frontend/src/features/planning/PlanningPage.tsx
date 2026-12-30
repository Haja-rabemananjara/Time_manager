import {
  CalendarDaysIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PlusIcon,
  RefreshCwIcon,
  SearchIcon,
  UsersRoundIcon,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { fr } from "react-day-picker/locale";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { SegmentedControl } from "@/components/shared/SegmentedControl";
import { ViewTabs } from "@/components/shared/ViewTabs";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MyLeaves } from "@/features/leaves/MyLeaves";
import { useManagedTeams } from "@/features/manager/hooks";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { useMediaQuery } from "@/features/auth/hooks/use-media-query";
import { useNow } from "@/features/auth/hooks/use-now";
import { getCurrentUser } from "@/features/auth/token-storage";
import { formatMinutes } from "@/features/dashboard/format";
import {
  addDays,
  formatDay,
  fromPickerDate,
  isoWeek,
  startOfWeek,
  today as dayOf,
  toPickerDate,
  type Day,
} from "@/lib/day";
import { cn } from "@/lib/utils";

import {
  cancelRemoteRequest,
  createSlot,
  deleteSlot,
  requestRemote,
  SlotError,
  updateSlot,
} from "./api";
import { DayPickerStrip, DayView } from "./components/DayView";
import { PersonalWeek } from "./components/PersonalWeek";
import { SlotDetail } from "./components/SlotDetail";
import { SlotDialog, type SlotTarget } from "./components/SlotDialog";
import { TeamWeek } from "./components/TeamWeek";
import { useTeamPeople } from "./hooks/use-team";
import { useWeekPlanning } from "./hooks/use-week-planning";
import { KIND_STYLES } from "./kinds";
import { KIND_LABELS, slotKind, type SlotKind } from "./labels";
import type { SlotFormValues } from "./schemas";
import { personName, type Person, type Schedule } from "./types";
import {
  absenceOn,
  canBeRemote,
  plannedMinutes,
  shortTime,
  slotsOn,
  weekDays,
  weekRangeLabel,
} from "./week";

type View = "me" | "team";
type Mode = "week" | "day";
/** What the owner of a slot can ask about it: remote work, or to withdraw it. */
type RemoteAction = { kind: "ask" | "withdraw"; slot: Schedule };

/** Primary actions and selected states use the near-black green of the logo. */
const INK = "bg-ink text-background hover:bg-ink/90";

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

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <span className="flex size-10 items-center justify-center rounded-full bg-primary-soft text-primary">
        <UsersRoundIcon className="size-5" aria-hidden />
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
  // Only an admin plans his own days; the others ask for remote work.
  const asksForOwnDays = role !== "admin" && Boolean(viewerId);
  const wide = useMediaQuery("(min-width: 1024px)");

  const now = useNow(60_000);
  const today = dayOf(now);
  const [monday, setMonday] = useState(() => startOfWeek(dayOf()));
  const [params, setParams] = useSearchParams();
  const view: View = params.get("vue") === "equipe" ? "team" : "me";
  const mode: Mode = params.get("affichage") === "jour" ? "day" : "week";
  const [pickedDay, setPickedDay] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [pickedTeam, setPickedTeam] = useState<string>();
  const [hidden, setHidden] = useState<Set<SlotKind>>(new Set());
  const [target, setTarget] = useState<SlotTarget | null>(null);
  const [selected, setSelected] = useState<Schedule | null>(null);
  const [toDelete, setToDelete] = useState<Schedule | null>(null);
  const [remoteAction, setRemoteAction] = useState<RemoteAction | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [isPending, setIsPending] = useState(false);

  const showTeam = canPlan && view === "team";
  const days = useMemo(() => weekDays(monday), [monday]);
  const todayIndex = days.indexOf(today);
  const dayIndex = pickedDay ?? Math.max(todayIndex, 0);
  const teams = useManagedTeams(viewer);
  const teamId = pickedTeam ?? teams.data?.[0]?.id;
  // "me": only the viewer's slots. "team": those of the team on screen.
  const shownId = showTeam ? teamId : viewerId;
  const week = useWeekPlanning(
    monday,
    shownId ? (showTeam ? { team: shownId } : { user: shownId }) : null,
  );
  const team = useTeamPeople(showTeam ? teamId : undefined, viewerId);
  const isCurrentWeek = monday === startOfWeek(today);
  const chipViewer = { id: viewerId, role };

  const people = useMemo(() => {
    const members = team.data ?? [];
    const query = search.trim().toLowerCase();
    if (!query) return members;
    return members.filter((person) =>
      `${personName(person)} ${person.email}`.toLowerCase().includes(query),
    );
  }, [team.data, search]);

  // Slots of the people on screen, then without the types switched off.
  const shownSlots = useMemo(() => {
    if (week.state.status !== "ready") return [];
    if (!showTeam) return week.state.slots;
    const ids = new Set(people.map((person) => person.id));
    return week.state.slots.filter((slot) => ids.has(slot.user.id));
  }, [week.state, showTeam, people]);
  const visibleSlots = shownSlots.filter((slot) => !hidden.has(slotKind(slot)));
  const absences = week.state.status === "ready" ? week.state.absences : [];
  const kindCounts = { office: 0, remote: 0, training: 0, leave: 0, sick: 0 };
  for (const slot of shownSlots) kindCounts[slotKind(slot)] += 1;

  // The viewer as a "person", for the day view of their own week.
  const me: Person[] = viewerId
    ? [
        {
          id: viewerId,
          email: viewer?.email ?? "",
          first_name: shownSlots[0]?.user.first_name ?? "Moi",
          last_name: shownSlots[0]?.user.last_name ?? "",
          role,
        },
      ]
    : [];
  const dayPeople = showTeam ? people : me;

  const remoteDays = new Set(
    shownSlots
      .filter((slot) => slotKind(slot) === "remote")
      .map((slot) => `${slot.user.id}|${slot.date}`),
  ).size;
  const leaveDays =
    dayPeople.reduce(
      (sum, person) =>
        sum + days.filter((day) => absenceOn(absences, day, person.id)).length,
      0,
    ) + shownSlots.filter((slot) => slot.type === "leave").length;
  const workDays = new Set(
    shownSlots.filter((slot) => slot.type === "work").map((slot) => slot.date),
  ).size;
  const stats = [
    {
      label: "Heures planifiées",
      value: formatMinutes(plannedMinutes(shownSlots)),
    },
    showTeam
      ? { label: "Membres affichés", value: String(people.length) }
      : { label: "Jours travaillés", value: String(workDays) },
    { label: "Télétravail", value: `${remoteDays} j` },
    { label: "Congés et absences", value: `${leaveDays} j` },
  ];

  function toggleKind(kind: SlotKind) {
    setHidden((current) => {
      const next = new Set(current);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });
  }

  /** Views live in the address: a view worth announcing deserves a link. */
  function setParam(key: string, value: string | null) {
    const next = new URLSearchParams(params);
    if (value === null) next.delete(key);
    else next.set(key, value);
    setParams(next);
  }

  /** Query string of a view, keeping whatever else is in the address. */
  function viewSearch(next: View) {
    const params2 = new URLSearchParams(params);
    if (next === "team") params2.set("vue", "equipe");
    else params2.delete("vue");
    const query = params2.toString();
    return query ? `?${query}` : "";
  }

  function changeMode(next: Mode) {
    setParam("affichage", next === "day" ? "jour" : null);
  }

  function goTo(nextMonday: Day) {
    setMonday(nextMonday);
    setSelected(null);
  }

  /** What the viewer may ask about one of their own slots. */
  function ownAction(slot: Schedule): RemoteAction["kind"] | null {
    if (!asksForOwnDays || slot.user.id !== viewerId || slot.type !== "work")
      return null;
    if (slot.remote_status === "pending") return "withdraw";
    if (slot.work_mode === "office" && canBeRemote(slot.date, today))
      return "ask";
    return null;
  }

  /** A free working day of the viewer's own week can be asked for. */
  function canAskOn(day: Day) {
    return (
      canBeRemote(day, today) &&
      slotsOn(shownSlots, day).length === 0 &&
      !absenceOn(absences, day)
    );
  }

  /** Wide screens show the detail panel; elsewhere a planner goes straight to the editor. */
  function openSlot(slot: Schedule) {
    const editable = role === "admin" || (canPlan && slot.user.id !== viewerId);
    if (!wide && editable) {
      setTarget({ kind: "edit", slot });
      return;
    }
    const action = ownAction(slot);
    if (!wide && action) {
      setRemoteAction({ kind: action, slot });
      return;
    }
    setSelected((current) => (current?.id === slot.id ? null : slot));
  }

  function openCreate(person: Person | null, day: Day) {
    setTarget({ kind: "create", person, date: day });
  }

  async function saveSlot(values: SlotFormValues, personId?: string) {
    if (!target) return;
    setIsPending(true);
    try {
      if (target.kind === "edit") {
        await updateSlot(target.slot.id, values);
        toast.success("Le créneau a été modifié.");
        setSelected(null);
      } else if (target.kind === "remote") {
        await createSlot({ ...values, user_id: viewerId ?? "" });
        toast.success("Votre demande de télétravail a été envoyée.");
      } else {
        const id = personId ?? target.person?.id ?? viewerId ?? "";
        await createSlot({ ...values, user_id: id });
        const person = target.person ?? people.find((entry) => entry.id === id);
        const name = person ? personName(person) : "";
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
      setSelected(null);
      week.reload();
    } catch {
      toast.error("Le créneau n'a pas pu être supprimé. Réessayez.");
    } finally {
      setIsPending(false);
      setToDelete(null);
    }
  }

  async function confirmRemote() {
    if (!remoteAction) return;
    const { kind, slot } = remoteAction;
    setIsPending(true);
    try {
      if (kind === "ask") {
        await requestRemote(slot.id);
        toast.success("Votre demande de télétravail a été envoyée.");
      } else {
        await cancelRemoteRequest(slot.id);
        toast.success("Votre demande de télétravail a été retirée.");
      }
      setSelected(null);
      week.reload();
    } catch (error) {
      toast.error(
        error instanceof SlotError
          ? error.message
          : "La demande n'a pas pu être envoyée. Réessayez.",
      );
    } finally {
      setIsPending(false);
      setRemoteAction(null);
    }
  }

  /** The owner's button in the detail panel, when there is something to ask. */
  function ownActions(slot: Schedule) {
    const kind = ownAction(slot);
    if (!kind) return undefined;
    return (
      <Button
        variant={kind === "ask" ? "default" : "outline"}
        className={cn("w-full", kind === "ask" && INK)}
        onClick={() => setRemoteAction({ kind, slot })}
      >
        {kind === "ask" ? "Demander le télétravail" : "Retirer la demande"}
      </Button>
    );
  }

  const dayStrip = (
    <DayPickerStrip
      days={days}
      value={dayIndex}
      todayIndex={todayIndex}
      onChange={setPickedDay}
    />
  );
  const dayView = (
    <DayView
      day={days[dayIndex]}
      people={dayPeople}
      slots={visibleSlots}
      absences={absences}
      viewer={chipViewer}
      onSelect={
        showTeam || role === "admin" || asksForOwnDays ? openSlot : undefined
      }
      onAdd={showTeam ? openCreate : undefined}
    />
  );

  let body: ReactNode;
  if (
    week.state.status === "loading" ||
    (showTeam && (teams.isLoading || team.isLoading))
  ) {
    body = <Loading />;
  } else if (
    week.state.status === "error" ||
    (showTeam && (teams.isError || team.isError))
  ) {
    body = (
      <Failed
        onRetry={() => {
          week.reload();
          if (showTeam) {
            teams.refetch();
            team.refetch();
          }
        }}
      />
    );
  } else if (showTeam && people.length === 0) {
    body = search ? (
      <Empty
        title="Aucun résultat"
        text="Essayez un autre nom ou une autre adresse e-mail."
      />
    ) : (
      <Empty
        title="Personne à planifier"
        text="Les membres de vos équipes apparaîtront ici dès qu'ils y seront ajoutés."
      />
    );
  } else if (mode === "day") {
    body = (
      <div className="pt-4">
        <div className="px-4">{dayStrip}</div>
        {dayView}
      </div>
    );
  } else if (showTeam) {
    body = (
      <>
        <div className="hidden md:block">
          <TeamWeek
            days={days}
            today={today}
            people={people}
            slots={visibleSlots}
            absences={absences}
            viewer={chipViewer}
            selectedId={selected?.id}
            onAdd={openCreate}
            onSelect={openSlot}
          />
        </div>
        {/* Phones: one day at a time, like a mobile app. */}
        <div className="pt-4 md:hidden">
          <div className="px-4">{dayStrip}</div>
          {dayView}
        </div>
      </>
    );
  } else {
    // Only an admin may plan himself: a manager cannot (backend rule).
    const editable = role === "admin";
    body = (
      <PersonalWeek
        days={days}
        today={today}
        slots={visibleSlots}
        absences={absences}
        viewer={chipViewer}
        onAdd={
          editable
            ? (day) => openCreate(me[0] ?? null, day)
            : asksForOwnDays
              ? (date) => setTarget({ kind: "remote", date })
              : undefined
        }
        canAdd={editable ? undefined : canAskOn}
        addLabel={editable ? undefined : "Télétravail"}
        addAriaLabel={editable ? undefined : "Demander le télétravail le"}
        onEdit={editable || asksForOwnDays ? openSlot : undefined}
      />
    );
  }

  const panelOpen = wide && selected !== null;

  return (
    <div className="relative isolate mx-auto max-w-6xl max-lg:overflow-x-clip">
      {/* One sphere of the logo and a mint glow behind the title. */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-16 -left-10 -z-10 h-56 w-[28rem] rounded-full bg-brand-mint/25 blur-3xl"
      />
      {canPlan && (
        <ViewTabs
          label="Vue du planning"
          value={view}
          onNavigate={() => setSelected(null)}
          tabs={[
            { value: "me", label: "Mon planning", search: viewSearch("me") },
            {
              value: "team",
              label: role === "admin" ? "Collaborateurs" : "Mon équipe",
              search: viewSearch("team"),
            },
          ]}
        />
      )}

      <header className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs text-muted-foreground">PrimeBank / Planning</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">
            {showTeam ? "Planning d'équipe" : "Mon planning"}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {showTeam && (
            <Button
              className={INK}
              onClick={() => openCreate(null, days[dayIndex])}
            >
              <PlusIcon aria-hidden />
              Nouveau créneau
            </Button>
          )}
        </div>
      </header>

      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="icon"
            aria-label="Semaine précédente"
            className="bg-card"
            onClick={() => goTo(addDays(monday, -7))}
          >
            <ChevronLeftIcon aria-hidden />
          </Button>
          <Button
            variant="outline"
            disabled={isCurrentWeek}
            className="bg-card"
            onClick={() => goTo(startOfWeek(dayOf()))}
          >
            Aujourd'hui
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Semaine suivante"
            className="bg-card"
            onClick={() => goTo(addDays(monday, 7))}
          >
            <ChevronRightIcon aria-hidden />
          </Button>
        </div>
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 className="text-lg font-semibold" aria-live="polite">
            {weekRangeLabel(monday)}
          </h2>
          <span className="text-sm text-muted-foreground">
            Semaine {isoWeek(monday)}
          </span>
          <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Aller à une date"
                className="size-8 self-center"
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
                selected={toPickerDate(monday)}
                defaultMonth={toPickerDate(monday)}
                onSelect={(day) => {
                  if (!day) return;
                  goTo(startOfWeek(fromPickerDate(day)));
                  setPickerOpen(false);
                }}
              />
            </PopoverContent>
          </Popover>
        </div>
        <div className="sm:ml-auto">
          <SegmentedControl
            label="Affichage"
            value={mode}
            onChange={changeMode}
            options={[
              { value: "day", label: "Jour" },
              { value: "week", label: "Semaine" },
            ]}
          />
        </div>
      </div>

      {week.state.status === "ready" && (
        <dl
          aria-label="Résumé de la semaine"
          className="mt-5 grid grid-cols-2 overflow-hidden rounded-xl border border-border bg-card shadow-soft lg:grid-cols-4"
        >
          {stats.map((stat, index) => (
            <div
              key={stat.label}
              className={cn(
                "px-5 py-4",
                index > 0 && "border-l border-border",
                index === 2 && "border-l-0 lg:border-l",
                index > 1 && "border-t border-border lg:border-t-0",
              )}
            >
              <dt className="text-xs text-muted-foreground">{stat.label}</dt>
              <dd className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
                {stat.value}
              </dd>
            </div>
          ))}
        </dl>
      )}

      <div
        className={cn(
          "mt-5 grid items-start gap-5",
          panelOpen && "lg:grid-cols-[minmax(0,1fr)_19rem]",
        )}
      >
        <section className="overflow-hidden rounded-xl border border-border bg-card shadow-soft">
          <div className="flex flex-wrap items-center gap-3 border-b border-border p-3">
            {showTeam && (teams.data?.length ?? 0) > 1 && (
              <Select
                value={teamId ?? ""}
                onValueChange={(next) => {
                  setPickedTeam(next);
                  setSearch("");
                }}
              >
                <SelectTrigger
                  className="w-full sm:w-56"
                  aria-label="Équipe affichée"
                >
                  <SelectValue placeholder="Choisir une équipe" />
                </SelectTrigger>
                <SelectContent>
                  {teams.data?.map((option) => (
                    <SelectItem key={option.id} value={option.id}>
                      {option.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {showTeam && (
              <div className="relative w-full sm:w-64">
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
            )}
            <div
              role="group"
              aria-label="Filtrer par type"
              className="flex flex-wrap gap-1.5 sm:ml-auto"
            >
              {(Object.keys(KIND_LABELS) as SlotKind[]).map((kind) => {
                const shown = !hidden.has(kind);
                return (
                  <button
                    key={kind}
                    type="button"
                    aria-pressed={shown}
                    onClick={() => toggleKind(kind)}
                    className={cn(
                      "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                      shown
                        ? "border-border bg-card text-foreground hover:bg-muted"
                        : "border-dashed border-border text-muted-foreground line-through",
                    )}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "size-2 rounded-full",
                        KIND_STYLES[kind].dot,
                        !shown && "opacity-40",
                      )}
                    />
                    {KIND_LABELS[kind]}
                    <span className="text-muted-foreground tabular-nums">
                      {kindCounts[kind]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          {body}
        </section>

        {panelOpen && selected && (
          <div className="lg:sticky lg:top-6">
            <SlotDetail
              slot={selected}
              people={showTeam ? people : me}
              slots={week.state.status === "ready" ? week.state.slots : []}
              absences={absences}
              viewer={chipViewer}
              canEdit={
                role === "admin" || (canPlan && selected.user.id !== viewerId)
              }
              onEdit={(slot) => setTarget({ kind: "edit", slot })}
              onDelete={setToDelete}
              onClose={() => setSelected(null)}
              actions={ownActions(selected)}
            />
          </div>
        )}
      </div>

      {!showTeam && asksForOwnDays && <MyLeaves />}

      <SlotDialog
        target={target}
        people={people}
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
            ? `Le créneau du ${formatDay(toDelete.date, { weekday: "long", day: "numeric", month: "long" })} de ${personName(toDelete.user)} sera retiré du planning.`
            : ""
        }
        confirmLabel="Supprimer"
        destructive
        onConfirm={confirmDelete}
        isPending={isPending}
      />

      <ConfirmDialog
        open={Boolean(remoteAction)}
        onOpenChange={(open) => !open && setRemoteAction(null)}
        title={
          remoteAction?.kind === "withdraw"
            ? "Retirer cette demande ?"
            : "Demander le télétravail ?"
        }
        description={remoteAction ? remoteText(remoteAction) : ""}
        confirmLabel={
          remoteAction?.kind === "withdraw"
            ? "Retirer la demande"
            : "Envoyer la demande"
        }
        destructive={remoteAction?.kind === "withdraw"}
        onConfirm={confirmRemote}
        isPending={isPending}
      />
    </div>
  );
}

/** What the confirmation says about the day concerned. */
function remoteText({ kind, slot }: RemoteAction) {
  const day = formatDay(slot.date, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const hours = `${shortTime(slot.planned_start)}-${shortTime(slot.planned_end)}`;
  return kind === "ask"
    ? `Le ${day} (${hours}) sera en attente jusqu'à la décision de votre manager.`
    : `Votre demande de télétravail du ${day} sera retirée.`;
}
