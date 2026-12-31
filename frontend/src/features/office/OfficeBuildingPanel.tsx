import type { BuildingSummary } from "./office-scene/building-summary";
import { type SceneScope, emptyTeamText } from "./office-scene/scene-rights";

type OfficeBuildingPanelProps = {
  summary: BuildingSummary | null;
  /** What the reader may see: a floor without people is empty, or out of their scope. */
  scope: SceneScope;
  onClose: () => void;
};

/**
 * Side panel describing the building selected in the 3D scene. It only shows
 * what the app knows: floors, the team drawn on each floor, and its occupants.
 */
export function OfficeBuildingPanel({
  summary,
  scope,
  onClose,
}: OfficeBuildingPanelProps) {
  if (!summary) {
    return (
      <aside
        aria-label="Informations sur le bâtiment"
        className="flex flex-col justify-center rounded-xl border border-dashed bg-card p-5 text-center"
      >
        <p className="text-sm font-medium">Aucun bâtiment sélectionné</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Cliquez un bâtiment dans la scène, ou choisissez-le dans la liste
          au-dessus de la scène.
        </p>
      </aside>
    );
  }

  return (
    <aside
      aria-labelledby="office-building-title"
      className="space-y-5 rounded-xl border bg-card p-5"
    >
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Bâtiment sélectionné
          </p>
          <h2
            id="office-building-title"
            className="truncate text-lg font-semibold"
          >
            {summary.name}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 rounded-md border px-2.5 py-1 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Fermer
        </button>
      </header>

      <dl className="grid auto-cols-fr grid-flow-col gap-3 text-center">
        <Stat label="Présents" value={summary.presentCount} />
        <Stat label="Personnes" value={summary.peopleCount} />
        {/* A desk that looks free may belong to somebody the reader cannot see. */}
        {scope === "company" && (
          <Stat label="Places libres" value={summary.freeSeatCount} />
        )}
      </dl>

      <section aria-label="Étages">
        <ol className="space-y-2">
          {summary.floors.map((floor) => (
            <li key={floor.floor} className="rounded-lg border p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">Étage {floor.floor}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {floor.label}
                </span>
              </div>
              {!floor.isCommon && floor.occupants.length > 0 && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {floor.presentCount} présent
                  {floor.presentCount > 1 ? "s" : ""} sur {floor.peopleCount} au
                  bureau aujourd'hui
                </p>
              )}
              {floor.isCommon ? (
                <p className="mt-1 text-sm text-muted-foreground">
                  Espace partagé, sans poste.
                </p>
              ) : floor.occupants.length > 0 ? (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {floor.occupants.map((name) => (
                    <li
                      key={name}
                      className="rounded-full bg-muted px-2.5 py-0.5 text-xs"
                    >
                      {name}
                    </li>
                  ))}
                  {floor.peopleCount > floor.occupants.length && (
                    <li className="px-1 py-0.5 text-xs text-muted-foreground">
                      + {floor.peopleCount - floor.occupants.length} dans la
                      liste
                    </li>
                  )}
                </ul>
              ) : (
                <p className="mt-1 text-sm text-muted-foreground">
                  {scope === "company"
                    ? "Aucun occupant pour le moment."
                    : `${emptyTeamText(scope)}.`}
                </p>
              )}
            </li>
          ))}
        </ol>
      </section>
    </aside>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-muted/60 px-2 py-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
