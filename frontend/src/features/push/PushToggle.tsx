import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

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
      ? "Activées sur cet appareil."
      : "Alertes actives même app fermée.";

  return (
    <div className="flex w-[220px] flex-col">
      <div className="flex items-center justify-center gap-2">
        <Switch
          id="push-switch"
          checked={checked}
          disabled={isPending || denied}
          onCheckedChange={(next) => (next ? enable() : disable())}
          aria-labelledby="push-label"
          aria-describedby="push-help"
          className="scale-75 border border-input data-[state=unchecked]:bg-white"
        />
        <Label
          id="push-label"
          htmlFor="push-switch"
          className="cursor-pointer leading-normal"
        >
          Notifications push
        </Label>
      </div>

      <p
        id="push-help"
        role={error ? "alert" : undefined}
        aria-live={error ? undefined : "polite"}
        className={cn(
          "text-center text-xs leading-relaxed",
          error ? "text-destructive" : "text-muted-foreground",
        )}
      >
        {error ?? help}
      </p>
    </div>
  );
}
