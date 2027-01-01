import { QRCodeSVG } from "qrcode.react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { secretOf, useConfirmMfa } from "../mfa";

type Props = {
  uri: string;
  onConfirmed: (codes: string[]) => void;
  onCancel: () => void;
};

/** Scan the QR code, then prove it worked with a first code. */
export function MfaSetupPanel({ uri, onConfirmed, onCancel }: Readonly<Props>) {
  const id = useId();
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const confirm = useConfirmMfa();

  const submit = () => {
    if (!code.trim()) {
      setProblem("Saisissez le code affiché par l'application.");
      return;
    }
    setProblem(null);
    confirm.mutate(code.trim(), {
      onSuccess: (result) => onConfirmed(result?.recovery_codes ?? []),
      onError: (error) => setProblem(error.message),
    });
  };

  return (
    <ol className="space-y-5 text-sm">
      <li className="space-y-3">
        <p className="font-medium">
          1. Scannez ce QR code avec votre application d'authentification
          (Microsoft Authenticator, Google Authenticator…).
        </p>
        <div className="w-fit rounded-lg border border-border bg-white p-3">
          <QRCodeSVG
            value={uri}
            size={176}
            role="img"
            aria-label="QR code d'activation de la double authentification"
          />
        </div>
        <p className="text-muted-foreground">
          Impossible de scanner ? Saisissez cette clé dans l'application :
        </p>
        <p className="font-mono text-base break-all" data-testid="mfa-secret">
          {secretOf(uri)}
        </p>
      </li>
      <li>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <Label htmlFor={`${id}-code`} className="font-medium">
            2. Saisissez le code à 6 chiffres affiché par l'application
          </Label>
          <Input
            id={`${id}-code`}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            className="max-w-40 font-mono tracking-widest"
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
          {problem && (
            <p role="alert" className="text-sm text-danger">
              {problem}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={confirm.isPending}>
              {confirm.isPending ? "Un instant…" : "Activer"}
            </Button>
            <Button type="button" variant="outline" onClick={onCancel}>
              Annuler
            </Button>
          </div>
        </form>
      </li>
    </ol>
  );
}
