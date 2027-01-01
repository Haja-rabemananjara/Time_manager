import { useState } from "react";
import {
  ArrowLeftIcon,
  CircleAlertIcon,
  KeyRoundIcon,
  Loader2Icon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import type { LoginTokens } from "../hooks/use-login";
import { useMfaVerify } from "../hooks/use-mfa-verify";

type MfaStepProps = {
  mfaToken: string;
  remember: boolean;
  onSuccess: (tokens: LoginTokens, remember: boolean) => void;
  onBack: () => void;
};

/** Second step of the password login: the code of the authenticator app. */
export function MfaStep({
  mfaToken,
  remember,
  onSuccess,
  onBack,
}: MfaStepProps) {
  const [code, setCode] = useState("");
  const [missing, setMissing] = useState(false);
  const { verify, isPending, error } = useMfaVerify();

  async function submit() {
    if (!code.trim()) {
      setMissing(true);
      return;
    }
    setMissing(false);
    const tokens = await verify(mfaToken, code.trim());
    if (tokens) onSuccess(tokens, remember);
  }

  return (
    <form
      noValidate
      className="space-y-4 lg:space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-danger/20 bg-danger-soft px-3.5 py-3 text-sm text-danger"
        >
          <CircleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>{error}</p>
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="mfa-code">Code de vérification</Label>
        <p id="mfa-code-help" className="text-sm text-muted-foreground">
          Saisissez le code à 6 chiffres de votre application
          d'authentification, ou un de vos codes de secours.
        </p>
        <div className="relative">
          <KeyRoundIcon
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            id="mfa-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            maxLength={20}
            className="h-10 pl-10 font-mono tracking-widest"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            aria-invalid={missing}
            aria-describedby={
              missing ? "mfa-code-help mfa-code-error" : "mfa-code-help"
            }
          />
        </div>
        {missing && (
          <p id="mfa-code-error" className="text-xs text-danger">
            Saisissez le code.
          </p>
        )}
      </div>

      <Button
        type="submit"
        disabled={isPending}
        className="h-10 w-full bg-linear-to-b from-primary to-primary-hover shadow-soft"
      >
        {isPending ? (
          <>
            <Loader2Icon className="animate-spin" aria-hidden />
            Vérification…
          </>
        ) : (
          "Vérifier"
        )}
      </Button>

      <Button type="button" variant="ghost" className="w-full" onClick={onBack}>
        <ArrowLeftIcon aria-hidden />
        Revenir à la connexion
      </Button>
    </form>
  );
}
