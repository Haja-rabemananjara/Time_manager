import { LaptopIcon, LogOutIcon, SmartphoneIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { timeAgo } from "@/components/shared/notifications/format";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatInstant } from "@/lib/day";

import { useCloseSessions, useSessions, type DeviceSession } from "../sessions";

const MOBILE = /iPhone|iPad|Android/;

const since = (iso: string) =>
  formatInstant(iso, { day: "numeric", month: "long" });

/** What the confirmation is about: one device, or all the others. */
type Target = { id: string; device: string } | "others";

/** The devices signed in to the account, each one can be signed out. */
export function DevicesSection() {
  const sessions = useSessions();
  const close = useCloseSessions();
  const [target, setTarget] = useState<Target | null>(null);

  const others = sessions.data?.filter((session) => !session.current) ?? [];

  const confirm = () => {
    if (!target) return;
    close.mutate(target === "others" ? null : target.id, {
      onSuccess: (count) => {
        toast.success(
          target === "others"
            ? `${count} appareil${count > 1 ? "s" : ""} déconnecté${count > 1 ? "s" : ""}.`
            : `${target.device} est déconnecté.`,
        );
        setTarget(null);
      },
      onError: () => toast.error("La déconnexion a échoué. Réessayez."),
    });
  };

  return (
    <section
      aria-labelledby="devices-title"
      className="rounded-xl border border-border bg-card p-6 shadow-soft"
    >
      <div className="mb-5 flex items-center gap-3">
        <span className="flex size-9 items-center justify-center rounded-lg bg-primary-soft text-primary">
          <LaptopIcon aria-hidden className="size-5" />
        </span>
        <div>
          <h2 id="devices-title" className="text-base font-semibold">
            Appareils connectés
          </h2>
          <p className="text-sm text-muted-foreground">
            Un appareil inconnu ? Déconnectez-le, puis changez votre mot de
            passe.
          </p>
        </div>
      </div>

      {sessions.isError ? (
        <p role="alert" className="text-sm text-danger">
          La liste des appareils n'a pas pu être chargée.
        </p>
      ) : !sessions.data ? (
        <Skeleton aria-busy="true" className="h-24 w-full rounded-lg" />
      ) : (
        <>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {sessions.data.map((session) => (
              <Device
                key={session.id}
                session={session}
                onClose={() =>
                  setTarget({ id: session.id, device: session.device })
                }
              />
            ))}
          </ul>
          {others.length > 1 && (
            <Button
              variant="outline"
              className="mt-4"
              onClick={() => setTarget("others")}
            >
              <LogOutIcon aria-hidden />
              Déconnecter les autres appareils
            </Button>
          )}
        </>
      )}

      <ConfirmDialog
        open={target !== null}
        onOpenChange={(open) => !open && setTarget(null)}
        title={
          target === "others"
            ? "Déconnecter les autres appareils ?"
            : `Déconnecter ${target?.device ?? ""} ?`
        }
        description={
          target === "others"
            ? `${others.length} appareils devront se reconnecter. Celui-ci reste connecté.`
            : "Cet appareil devra se reconnecter avec votre mot de passe."
        }
        confirmLabel="Déconnecter"
        destructive
        isPending={close.isPending}
        onConfirm={confirm}
      />
    </section>
  );
}

function Device({
  session,
  onClose,
}: {
  session: DeviceSession;
  onClose: () => void;
}) {
  const Icon = MOBILE.test(session.device) ? SmartphoneIcon : LaptopIcon;
  return (
    <li className="flex flex-wrap items-center gap-3 p-3">
      <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
          {session.device}
          {session.current && (
            <Badge className="bg-success-soft text-success">Cet appareil</Badge>
          )}
        </p>
        <p className="text-xs text-muted-foreground">
          Connecté depuis le {since(session.created_at)} ·{" "}
          {session.current
            ? "Actif maintenant"
            : `Actif : ${timeAgo(session.last_seen_at).toLowerCase()}`}
        </p>
      </div>
      {!session.current && (
        <Button
          variant="ghost"
          size="sm"
          aria-label={`Déconnecter ${session.device}`}
          onClick={onClose}
        >
          Déconnecter
        </Button>
      )}
    </li>
  );
}
