import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

import { usePush } from "./use-push";

export function PushToggle() {
  const { status, mode, isPending, error, enable, disable } = usePush();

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
      ? mode === "page"
        ? "Activées tant que l'application est ouverte."
        : "Activées sur cet appareil."
      : "Rappels et alertes de conformité, même quand l'application est fermée.";

  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <Label
          id="push-label"
          htmlFor="push-switch"
          className="cursor-pointer text-sm font-medium"
        >
          Notifications push sur cet appareil
        </Label>
        <p
          id="push-help"
          role={error ? "alert" : undefined}
          aria-live={error ? undefined : "polite"}
          className={cn(
            "text-xs",
            error ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {error ?? help}
        </p>
      </div>
      <Switch
        id="push-switch"
        checked={checked}
        disabled={isPending || denied}
        onCheckedChange={(next) => (next ? enable() : disable())}
        aria-labelledby="push-label"
        aria-describedby="push-help"
      />
    </div>
  );
}
