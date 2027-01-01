import { ShieldCheckIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

import {
  useDisableMfa,
  useMfaStatus,
  useNewRecoveryCodes,
  useStartMfaSetup,
} from "../mfa";
import { MfaCodeDialog } from "./MfaCodeDialog";
import { MfaSetupPanel } from "./MfaSetupPanel";
import { RecoveryCodesPanel } from "./RecoveryCodesPanel";

type Dialog = "codes" | "disable" | null;

/** Two-step sign-in with an authenticator app, for the password login. */
export function MfaSection() {
  const status = useMfaStatus();
  const start = useStartMfaSetup();
  const newCodes = useNewRecoveryCodes();
  const disable = useDisableMfa();
  const [uri, setUri] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);

  const begin = () =>
    start.mutate(undefined, {
      onSuccess: (result) => setUri(result.otpauth_uri),
      onError: (error) => toast.error(error.message),
    });

  const left = status.data?.recovery_codes_left ?? 0;

  return (
    <section
      aria-labelledby="mfa-title"
      className="rounded-xl border border-border bg-card p-6 shadow-soft"
    >
      <div className="mb-5 flex items-center gap-3">
        <span className="flex size-9 items-center justify-center rounded-lg bg-primary-soft text-primary">
          <ShieldCheckIcon aria-hidden className="size-5" />
        </span>
        <div>
          <h2
            id="mfa-title"
            className="flex flex-wrap items-center gap-2 text-base font-semibold"
          >
            Double authentification
            {status.data?.enabled && (
              <Badge className="bg-success-soft text-success">Activée</Badge>
            )}
          </h2>
          <p className="text-sm text-muted-foreground">
            Un code de votre téléphone en plus du mot de passe. La connexion
            Microsoft n'est pas concernée.
          </p>
        </div>
      </div>

      {status.isError ? (
        <p role="alert" className="text-sm text-danger">
          L'état de la double authentification n'a pas pu être chargé.
        </p>
      ) : !status.data ? (
        <Skeleton aria-busy="true" className="h-16 w-full rounded-lg" />
      ) : codes ? (
        <RecoveryCodesPanel codes={codes} onDone={() => setCodes(null)} />
      ) : uri ? (
        <MfaSetupPanel
          uri={uri}
          onConfirmed={(created) => {
            setUri(null);
            setCodes(created);
            toast.success("La double authentification est activée.");
          }}
          onCancel={() => setUri(null)}
        />
      ) : status.data.enabled ? (
        <div className="space-y-4">
          <p className="text-sm">
            {left} code{left > 1 ? "s" : ""} de secours restant
            {left > 1 ? "s" : ""}.
            {left <= 2 && " Pensez à en créer de nouveaux."}
          </p>
          <div className="flex flex-wrap gap-3">
            <Button variant="outline" onClick={() => setDialog("codes")}>
              Nouveaux codes de secours
            </Button>
            <Button variant="outline" onClick={() => setDialog("disable")}>
              Désactiver
            </Button>
          </div>
        </div>
      ) : (
        <Button onClick={begin} disabled={start.isPending}>
          {start.isPending
            ? "Un instant…"
            : "Activer la double authentification"}
        </Button>
      )}

      <MfaCodeDialog
        open={dialog === "codes"}
        title="Créer de nouveaux codes de secours ?"
        description="Les anciens codes ne fonctionneront plus."
        confirmLabel="Créer les codes"
        isPending={newCodes.isPending}
        onSubmit={async ({ code }) => {
          const result = await newCodes.mutateAsync(code);
          setCodes(result?.recovery_codes ?? []);
        }}
        onClose={() => setDialog(null)}
      />
      <MfaCodeDialog
        open={dialog === "disable"}
        title="Désactiver la double authentification ?"
        description="La connexion par mot de passe ne demandera plus de code."
        confirmLabel="Désactiver"
        withPassword
        destructive
        isPending={disable.isPending}
        onSubmit={async (values) => {
          await disable.mutateAsync(values);
          toast.success("La double authentification est désactivée.");
        }}
        onClose={() => setDialog(null)}
      />
    </section>
  );
}
