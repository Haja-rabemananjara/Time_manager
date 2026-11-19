import { usePush } from "./use-push";

export function PushToggle() {
  const { status, isPending, error, enable, disable } = usePush();

  if (status === "unsupported") {
    return (
      <p className="text-sm text-muted-foreground">
        Les notifications push ne sont pas disponibles sur ce navigateur.
      </p>
    );
  }

  const checked = status === "subscribed";
  const denied = status === "denied";

  const help = denied
    ? "Les notifications sont bloquées. Autorisez-les dans les réglages de votre navigateur (icône à gauche de l'adresse), puis rechargez la page."
    : checked
      ? "Vous recevez les notifications sur cet appareil."
      : "Recevez vos notifications même quand l'application est fermée.";

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-3">
        <button
          id="push-switch"
          type="button"
          role="switch"
          aria-checked={checked}
          aria-describedby="push-help"
          disabled={isPending || denied}
          onClick={() => (checked ? disable() : enable())}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
            checked ? "bg-primary" : "bg-muted"
          }`}
        >
          <span
            aria-hidden="true"
            className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
              checked ? "translate-x-6" : "translate-x-1"
            }`}
          />
        </button>
        <label htmlFor="push-switch" className="text-sm font-medium">
          Notifications push
        </label>
      </div>
      <p
        id="push-help"
        aria-live="polite"
        className="text-xs text-muted-foreground"
      >
        {help}
      </p>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
