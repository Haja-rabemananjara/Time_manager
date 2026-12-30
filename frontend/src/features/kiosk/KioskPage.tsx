import { QRCodeSVG } from "qrcode.react";
import { useEffect, useId, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import {
  forgetKioskKey,
  groupCode,
  readKioskKey,
  saveKioskKey,
  scanUrl,
} from "./api";
import { useKioskCode } from "./use-kiosk-code";

const STEP_SECONDS = 30;

function KioskSetup({ onActivate }: { onActivate: (key: string) => void }) {
  const id = useId();
  const [value, setValue] = useState("");

  return (
    <form
      className="w-full max-w-sm space-y-4 text-left"
      onSubmit={(event) => {
        event.preventDefault();
        if (value.trim()) onActivate(value.trim());
      }}
    >
      <h1 className="text-2xl font-bold">Activer la borne</h1>
      <p className="text-sm text-muted-foreground">
        Collez la clé affichée par la commande create_kiosk. Elle reste sur cet
        appareil.
      </p>
      <div className="space-y-2">
        <Label htmlFor={`${id}-key`}>Clé de la borne</Label>
        <Input
          id={`${id}-key`}
          type="password"
          autoComplete="off"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      </div>
      <Button type="submit" className="w-full">
        Activer la borne
      </Button>
    </form>
  );
}

function useSecondsLeft(until: number | null, cap: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  if (until === null) return 0;
  return Math.min(cap, Math.max(0, Math.ceil((until - now) / 1000)));
}

function KioskScreen({
  kioskKey,
  onReset,
}: {
  kioskKey: string;
  onReset: () => void;
}) {
  const state = useKioskCode(kioskKey);
  const ready = state.status === "ready";
  const left = useSecondsLeft(
    ready ? state.until : null,
    ready ? state.data.expires_in : 0,
  );

  if (state.status === "revoked") {
    return (
      <div role="alert" className="max-w-sm space-y-4">
        <h1 className="text-2xl font-bold">Borne désactivée</h1>
        <p className="text-sm text-muted-foreground">
          La clé a été refusée : la borne a été désactivée ou sa clé a changé.
        </p>
        <Button onClick={onReset}>Saisir une nouvelle clé</Button>
      </div>
    );
  }

  if (state.status !== "ready") {
    return (
      <p role="status" className="text-lg text-muted-foreground">
        {state.status === "offline"
          ? "Connexion perdue, nouvelle tentative dans quelques secondes."
          : "Chargement du code."}
      </p>
    );
  }

  const { code, kiosk } = state.data;
  return (
    <div className="flex flex-col items-center gap-6">
      <p className="text-sm font-medium text-muted-foreground">{kiosk}</p>
      <h1 className="text-3xl font-bold tracking-tight">
        Scannez pour pointer
      </h1>
      <div className="rounded-2xl bg-white p-6 shadow-soft">
        <QRCodeSVG
          value={scanUrl(code)}
          size={320}
          role="img"
          aria-label="QR code de pointage"
        />
      </div>
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">
          Ou saisissez ce code dans l'application
        </p>
        <p
          aria-live="polite"
          className="font-mono text-5xl font-semibold tracking-widest tabular-nums"
        >
          {groupCode(code)}
        </p>
      </div>
      <div className="w-72 space-y-2">
        <div
          role="progressbar"
          aria-label="Temps avant le prochain code"
          aria-valuemin={0}
          aria-valuemax={STEP_SECONDS}
          aria-valuenow={left}
          className="h-2 overflow-hidden rounded-full bg-muted"
        >
          <div
            className="h-full bg-primary transition-[width] duration-1000 ease-linear"
            style={{ width: `${(left / STEP_SECONDS) * 100}%` }}
          />
        </div>
        <p className="text-sm text-muted-foreground tabular-nums">
          Nouveau code dans {left} s
        </p>
      </div>
    </div>
  );
}

/** Full-screen page for the tablet at the entrance. No account: only its key. */
export default function KioskPage() {
  const [params] = useSearchParams();
  const [key, setKey] = useState(() => {
    if (params.has("reset")) forgetKioskKey();
    return readKioskKey();
  });

  const activate = (value: string) => {
    saveKioskKey(value);
    setKey(value);
  };
  const reset = () => {
    forgetKioskKey();
    setKey(null);
  };

  return (
    <main className="flex min-h-svh flex-col items-center justify-center bg-background p-6 text-center">
      {key ? (
        <KioskScreen key={key} kioskKey={key} onReset={reset} />
      ) : (
        <KioskSetup onActivate={activate} />
      )}
    </main>
  );
}
