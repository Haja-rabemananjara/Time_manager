import {
  ExternalLinkIcon,
  LocateFixedIcon,
  LocateIcon,
  MapPinIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";

import {
  mapLink,
  useLiveLocation,
  type LiveLocation,
  type Position,
} from "../use-live-location";

const MESSAGES: Partial<Record<LiveLocation["status"], string>> = {
  unsupported: "Votre navigateur ne sait pas donner votre position.",
  searching: "Recherche de votre position…",
  denied:
    "Vous avez refusé l'accès à votre position. Autorisez-le dans les réglages du site de votre navigateur, puis réessayez.",
  unavailable:
    "Votre position n'est pas disponible pour le moment (pas de signal ou localisation coupée sur l'appareil).",
  timeout: "La recherche a pris trop de temps. Réessayez.",
};

const coordinate = new Intl.NumberFormat("fr-FR", {
  minimumFractionDigits: 5,
  maximumFractionDigits: 5,
});
const metres = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const time = new Intl.DateTimeFormat("fr-FR", { timeStyle: "medium" });

function Details({ position }: { position: Position }) {
  return (
    <>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg bg-muted/60 p-4 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-muted-foreground">Latitude</dt>
          <dd className="font-mono font-medium">
            {coordinate.format(position.latitude)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Longitude</dt>
          <dd className="font-mono font-medium">
            {coordinate.format(position.longitude)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Précision</dt>
          <dd className="font-medium">
            ± {metres.format(position.accuracy)} m
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Mesurée à</dt>
          <dd className="font-medium">{time.format(position.at)}</dd>
        </div>
      </dl>
      <p className="text-xs text-muted-foreground">
        <a
          href={mapLink(position)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Ouvrir dans une carte (nouvel onglet)"
          className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline"
        >
          Ouvrir dans une carte
          <ExternalLinkIcon aria-hidden className="size-3.5" />
        </a>{" "}
        · OpenStreetMap recevra alors votre position, seulement si vous cliquez.
      </p>
    </>
  );
}

/** The person's own live position; it never leaves this page. */
export function LocationSection() {
  const { state, start, stop } = useLiveLocation();
  const running = state.status === "searching" || state.status === "tracking";

  return (
    <section
      aria-labelledby="location-title"
      className="rounded-xl border border-border bg-card p-6 shadow-soft"
    >
      <div className="mb-5 flex items-center gap-3">
        <span className="flex size-9 items-center justify-center rounded-lg bg-primary-soft text-primary">
          <MapPinIcon aria-hidden className="size-5" />
        </span>
        <div>
          <h2 id="location-title" className="text-base font-semibold">
            Localisation en direct
          </h2>
          <p className="text-sm text-muted-foreground">
            Votre position exacte, visible par vous seul. Elle reste sur cet
            appareil : elle n'est ni envoyée ni enregistrée.
          </p>
        </div>
      </div>

      <div className="space-y-4">
        {state.status === "tracking" && <Details position={state.position} />}

        <p role="status" aria-live="polite" className="text-sm">
          {MESSAGES[state.status] ??
            (state.status === "tracking"
              ? "Position suivie en direct."
              : "La recherche démarre seulement quand vous le demandez.")}
        </p>

        {state.status !== "unsupported" &&
          (running ? (
            <Button variant="outline" onClick={stop}>
              <LocateIcon aria-hidden />
              Arrêter le suivi
            </Button>
          ) : (
            <Button onClick={start}>
              <LocateFixedIcon aria-hidden />
              {state.status === "idle" ? "Afficher ma position" : "Réessayer"}
            </Button>
          ))}
      </div>
    </section>
  );
}
