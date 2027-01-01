import { useMemo, useRef, useState } from "react";

import { getCurrentUser } from "@/features/auth/token-storage";
import { useWaitingLeaves } from "@/features/leaves/hooks";
import { usePendingRemote } from "@/features/manager/hooks";
import { useUsers } from "@/features/teams/hooks";
import type { Pole } from "@/features/users/types";
import { addDays, today as currentDay } from "@/lib/day";

import { OfficeBuildingPanel } from "./OfficeBuildingPanel";
import { type OfficeSceneHandle, OfficeScene3D } from "./OfficeScene3D";
import { OfficeSceneFilters } from "./OfficeSceneFilters";
import { OfficeSceneToolbar } from "./OfficeSceneToolbar";
import { OfficeServiceNav } from "./OfficeServiceNav";
import { PersonRequests } from "./PersonRequests";
import { OfficePresence } from "./presence/OfficePresence";
import { usePresenceToday } from "./presence/hooks";
import {
  DESKS_PER_FLOOR,
  DESK_COUNT,
  applyPendingRequests,
  applyPresence,
  buildDesks,
  type Desk,
  findDeskOf,
  occupantsOf,
  type SeatingRule,
  unseatedPeople,
} from "./office-model";
import { summarizeBuilding } from "./office-scene/building-summary";
import type { CameraPreset } from "./office-scene/createOfficeScene";
import { floorOfPole, locateDesk } from "./office-scene/layout";
import {
  NO_FILTER,
  type SceneFilter,
  countFacets,
  headcounts,
  matchingIds,
} from "./office-scene/scene-filters";
import {
  canDecideFor,
  emptyTeamText,
  scopeOf,
} from "./office-scene/scene-rights";
import {
  COMMON_KEY,
  type ServiceTarget,
  findServiceTarget,
  isPoleKey,
} from "./office-scene/services";

/** Seats are shared by floor, so every department of the 3D office is filled. */
const SEATING_RULE: SeatingRule = {
  groupOf: (person) => floorOfPole(person.pole),
  perGroup: DESKS_PER_FLOOR,
};

/** Days ahead read for pending requests, as on the manager page. */
const REQUEST_HORIZON_DAYS = 30;

const NO_REQUESTS: never[] = [];

/**
 * Office overview for every role. The users, presence and schedules APIs are
 * scoped by role: an employee gets their own desk, a manager their team, an
 * admin the company. The page draws what they return and invents nobody.
 *
 * The filters highlight people in the scene and narrow the counters. The
 * building and team buttons move the camera. All controls live outside the
 * scene's aria-hidden wrapper, so the keyboard reaches every one of them.
 */
export function OfficePage() {
  const user = getCurrentUser();
  const scope = scopeOf(user);

  const users = useUsers();
  const people = useMemo(
    () => (users.data ?? []).filter((account) => account.is_active),
    [users.data],
  );
  // Same query as the presence list below (shared cache, refreshed every
  // minute): when someone clocks in, their desk updates in the 3D view.
  const presence = usePresenceToday();
  const presenceEntries = presence.data?.results;

  const today = currentDay();
  const pendingRemote = usePendingRemote(
    today,
    addDays(today, REQUEST_HORIZON_DAYS),
  );
  const requests = pendingRemote.data ?? NO_REQUESTS;
  const waitingLeaves = useWaitingLeaves();
  const leaves = waitingLeaves.data ?? NO_REQUESTS;

  // The plan has fewer desks than the company has people. It draws `desks`,
  // but every counter reads `everyone`, like the presence list.
  const { desks, everyone } = useMemo(() => {
    const withStatuses = (plan: Desk[]) =>
      applyPendingRequests(applyPresence(plan, presenceEntries ?? []), [
        ...requests,
        ...leaves.map(({ requester }) => ({ user: requester })),
      ]);
    return {
      desks: withStatuses(buildDesks(people, DESK_COUNT, SEATING_RULE)),
      everyone: occupantsOf(withStatuses(buildDesks(people, people.length))),
    };
  }, [people, presenceEntries, requests, leaves]);
  const unseated = useMemo(
    () => unseatedPeople(people, desks),
    [people, desks],
  );

  const [filter, setFilter] = useState<SceneFilter>(NO_FILTER);
  const counts = useMemo(
    () => countFacets(everyone, filter),
    [everyone, filter],
  );
  const litPeople = useMemo(
    () => matchingIds(everyone, filter),
    [everyone, filter],
  );
  const teamCounts = useMemo(() => headcounts(everyone), [everyone]);

  const sceneRef = useRef<OfficeSceneHandle>(null);
  const [highlightedPerson, setHighlightedPerson] = useState<string | null>(
    null,
  );
  const [sheetRequest, setSheetRequest] = useState<{ id: string } | null>(null);
  const [selectedBuilding, setSelectedBuilding] = useState<number | null>(null);
  const [autoRotate, setAutoRotate] = useState(false);
  const summary = useMemo(
    () =>
      selectedBuilding === null
        ? null
        : summarizeBuilding(selectedBuilding, desks, everyone),
    [selectedBuilding, desks, everyone],
  );

  const stopAutoRotate = () => {
    setAutoRotate(false);
    sceneRef.current?.setAutoRotate(false);
  };

  const handlePreset = (preset: CameraPreset) =>
    sceneRef.current?.moveCamera(preset);

  const handleZoom = (direction: "in" | "out") =>
    sceneRef.current?.zoomBy(direction === "in" ? 0.7 : 1.4);

  const handleToggleAutoRotate = () => {
    const next = !autoRotate;
    setAutoRotate(next);
    sceneRef.current?.setAutoRotate(next);
  };

  const setTeam = (team: SceneFilter["team"]) =>
    setFilter((current) => ({ ...current, team }));

  // Choosing a building by hand (scene, button, panel) leaves the team.
  const chooseBuilding = (index: number | null) => {
    setTeam(null);
    setSelectedBuilding(index);
  };

  const handleBuildingButton = (index: number) => {
    chooseBuilding(index);
    sceneRef.current?.focusBuilding(index);
  };

  // Overview: no team, no selection, the camera back. Status and role stay.
  const handleOverview = () => {
    setTeam(null);
    setHighlightedPerson(null);
    setSelectedBuilding(null);
    stopAutoRotate();
    sceneRef.current?.moveCamera("overview");
  };

  const handleService = (target: ServiceTarget) => {
    if (target.key === filter.team) {
      handleOverview();
      return;
    }
    const team = target.key === COMMON_KEY ? null : target.key;
    setTeam(team);
    setSelectedBuilding(target.building);
    sceneRef.current?.focusFloor(
      target.building,
      target.floor,
      team ?? undefined,
    );
  };

  // A figure clicked in the 3D view: mark it and open the same sheet as the list.
  const handleScenePerson = (personId: string) => {
    setHighlightedPerson(personId);
    setSheetRequest({ id: personId });
  };

  /** "Poste 03 · Étage 2 · Finance & Opérations", or null without a desk. */
  const describeDesk = (personId: string): string | null => {
    const desk = findDeskOf(desks, personId);
    if (!desk) return null;
    const place = locateDesk(desk.id, desks);
    const seat = `Poste ${String(desk.index + 1).padStart(2, "0")}`;
    return place
      ? `${seat} · Étage ${place.floor + 1} · ${place.department.label}`
      : seat;
  };

  const visibleIds = useMemo(
    () => new Set(people.map((person) => person.id)),
    [people],
  );
  const renderRequests = (personId: string) => (
    <PersonRequests
      requests={requests.filter((request) => request.user.id === personId)}
      leaves={leaves.filter((leave) => leave.requester.id === personId)}
      canDecide={canDecideFor(user, personId, visibleIds)}
    />
  );

  // The presence list follows the team; its own filter moves the camera too.
  const presencePole: Pole | "all" = isPoleKey(filter.team)
    ? filter.team
    : "all";

  const handlePoleFilter = (pole: Pole | "all") => {
    const target = pole === "all" ? undefined : findServiceTarget(pole);
    if (target) handleService(target);
    else handleOverview();
  };

  const notices = [
    people.length === 0 && "Aucune personne à afficher pour le moment.",
    presenceEntries === undefined &&
      "La présence du jour n'a pas pu être chargée : les statuts sont inconnus.",
    (pendingRemote.isError || waitingLeaves.isError) &&
      "Les demandes en attente n'ont pas pu être chargées. Rechargez la page pour réessayer.",
    unseated.length > 0 &&
      `Le plan montre ${people.length - unseated.length} personnes sur ${people.length}, faute de place. Les compteurs et la liste portent sur tout le monde.`,
  ].filter((notice) => notice !== false);

  // "Fetched", not "pending": after a failure the presence list asks again when
  // it mounts, which would bring this loading state back and unmount it, forever.
  const isLoading = users.isPending || !presence.isFetched;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Plan du bureau</h1>
        <p className="text-sm text-muted-foreground">
          Le siège vu par équipe : qui est au bureau aujourd'hui, et quelles
          demandes attendent une réponse. La liste sous le plan donne tout le
          monde.
        </p>
      </header>

      {isLoading ? (
        <div
          role="status"
          aria-live="polite"
          className="flex h-105 items-center justify-center rounded-xl border bg-muted/40 text-sm text-muted-foreground"
        >
          Chargement du plan…
        </div>
      ) : (
        <>
          {users.isError ? (
            <p
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm"
            >
              Les comptes n'ont pas pu être chargés, le plan ne peut pas être
              affiché. Rechargez la page pour réessayer.
            </p>
          ) : (
            <>
              {notices.length > 0 && (
                <div
                  role="status"
                  className="space-y-1 rounded-lg border bg-muted px-4 py-2 text-sm"
                >
                  {notices.map((notice) => (
                    <p key={notice}>{notice}</p>
                  ))}
                </div>
              )}

              <div className="space-y-2">
                <OfficeSceneFilters
                  filter={filter}
                  counts={counts}
                  onChange={setFilter}
                />
                <OfficeServiceNav
                  activeKey={filter.team}
                  selectedBuilding={selectedBuilding}
                  headcounts={teamCounts}
                  emptyText={emptyTeamText(scope)}
                  onSelect={handleService}
                  onSelectBuilding={handleBuildingButton}
                  onOverview={handleOverview}
                />
              </div>

              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
                <div className="relative min-w-0">
                  {/* Hidden from screen readers: the filters, the building
                      panel and the presence list carry the same information. */}
                  <div aria-hidden="true">
                    <OfficeScene3D
                      ref={sceneRef}
                      desks={desks}
                      litPeople={litPeople}
                      scope={scope}
                      selectedBuilding={selectedBuilding}
                      onSelectBuilding={chooseBuilding}
                      highlightedPersonId={highlightedPerson}
                      onSelectPerson={handleScenePerson}
                      className="h-[clamp(440px,calc(100dvh-360px),680px)] w-full overflow-hidden rounded-xl border bg-card"
                    />
                  </div>
                  <div className="absolute inset-x-3 bottom-3">
                    <OfficeSceneToolbar
                      onPreset={handlePreset}
                      onZoom={handleZoom}
                      autoRotate={autoRotate}
                      onToggleAutoRotate={handleToggleAutoRotate}
                    />
                  </div>
                </div>
                <OfficeBuildingPanel
                  summary={summary}
                  scope={scope}
                  onClose={() => chooseBuilding(null)}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Glisser pour tourner · molette pour zoomer · survoler une
                personne pour voir son nom, son équipe et son statut · cliquer
                une personne, ici ou dans la liste, pour ouvrir sa fiche.
              </p>
            </>
          )}

          <OfficePresence
            pole={presencePole}
            onPoleChange={handlePoleFilter}
            onSelectEmployee={setHighlightedPerson}
            sheetRequest={sheetRequest}
            describeDesk={describeDesk}
            renderRequests={renderRequests}
          />
        </>
      )}
    </div>
  );
}
