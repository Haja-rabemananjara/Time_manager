import { Loader2Icon, LogInIcon, LogOutIcon, MapPinIcon } from "lucide-react";
import { useId, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useClock } from "@/features/dashboard/hooks/use-clock";
import { punchMessage } from "@/features/dashboard/punch";

const SIX_DIGITS = /^\d{6}$/;

const digitsOf = (value: string) => value.replace(/\s/g, "");

/** Opened by the QR code of a kiosk, or by hand with the code it shows. */
export default function ScanPage() {
  const id = useId();
  const [params] = useSearchParams();
  const [code, setCode] = useState(params.get("c") ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const { state, pending, clockInAtKiosk, clockOutAtKiosk } = useClock();

  if (done) {
    return (
      <section className="mx-auto max-w-md space-y-4 rounded-xl border border-border bg-card p-6 text-center shadow-soft">
        <MapPinIcon aria-hidden className="mx-auto size-8 text-primary" />
        <p role="status" className="text-lg font-semibold">
          {done}
        </p>
        <Button asChild variant="outline">
          <Link to="/accueil">Retour à l'accueil</Link>
        </Button>
      </section>
    );
  }

  const ready = state.status === "ready";
  const working = ready && state.openClock !== null;

  const submit = () => {
    const digits = digitsOf(code);
    if (!SIX_DIGITS.test(digits)) {
      setProblem("Saisissez les 6 chiffres affichés sur la borne.");
      return;
    }
    setProblem(null);
    const action = working ? clockOutAtKiosk(digits) : clockInAtKiosk(digits);
    action
      .then((clock) => setDone(punchMessage(clock)))
      .catch((error: Error) =>
        setProblem(
          `${error.message} Scannez à nouveau le QR code de la borne.`,
        ),
      );
  };

  return (
    <section className="mx-auto max-w-md space-y-5 rounded-xl border border-border bg-card p-6 shadow-soft">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Pointer à la borne</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {state.status === "error"
            ? "Votre état de pointage n'a pas pu être chargé."
            : working
              ? "Vous êtes en service : ce scan enregistre votre départ."
              : "Ce scan enregistre votre arrivée au bureau."}
        </p>
      </div>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <div className="space-y-2">
          <Label htmlFor={`${id}-code`}>Code affiché sur la borne</Label>
          <Input
            id={`${id}-code`}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            className="max-w-40 font-mono text-lg tracking-widest"
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
        </div>
        {problem && (
          <p role="alert" className="text-sm text-danger">
            {problem}
          </p>
        )}
        <Button
          type="submit"
          size="lg"
          className="w-full"
          variant={working ? "destructive" : "default"}
          disabled={!ready || pending}
        >
          {pending ? (
            <Loader2Icon aria-hidden className="animate-spin" />
          ) : working ? (
            <LogOutIcon aria-hidden />
          ) : (
            <LogInIcon aria-hidden />
          )}
          {working ? "Pointer mon départ" : "Pointer mon arrivée"}
        </Button>
      </form>
    </section>
  );
}
