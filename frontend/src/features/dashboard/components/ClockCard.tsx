import { Loader2Icon, LogInIcon, LogOutIcon, MapPinIcon } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatTime } from "@/lib/day";

import type { WorkMode } from "../hooks/use-clock";
import { formatMinutes } from "../format";

type ClockCardProps = {
  now: Date;
  clockedInAt: string | null;
  todayMinutes: number;
  sessionMode: "office" | "remote" | null;
  pending: boolean;
  unavailable?: boolean;
  onClockIn: (workMode: WorkMode) => void;
  onClockOut: () => void;
};

export function ClockCard({
  now,
  clockedInAt,
  todayMinutes,
  sessionMode,
  pending,
  unavailable = false,
  onClockIn,
  onClockOut,
}: Readonly<ClockCardProps>) {
  const working = clockedInAt !== null;
  const elapsedMinutes =
    working && clockedInAt
      ? Math.max(
          0,
          Math.floor((now.getTime() - new Date(clockedInAt).getTime()) / 60000),
        )
      : 0;
  const disabled = pending || unavailable;
  const tooltipMessage = pending
    ? "Enregistrement en cours…"
    : "Pointage indisponible pour le moment";
  const [workMode, setWorkMode] = useState<WorkMode>("office");
  const time = formatTime(now);

  const handleClick = () => {
    if (disabled) return;
    if (working) onClockOut();
    else onClockIn(workMode);
  };

  const actionButton = (
    <Button
      size="lg"
      variant={working ? "destructive" : "default"}
      aria-disabled={disabled}
      onClick={handleClick}
      className="w-full sm:w-auto aria-disabled:pointer-events-auto aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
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
  );

  return (
    <section
      aria-label="Pointage du jour"
      className="rounded-xl border border-border bg-card p-6 shadow-soft"
    >
      <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-4xl font-semibold tracking-tight tabular-nums">
            {time}
          </p>
          <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
            <span
              aria-hidden
              className={
                working
                  ? "size-2 rounded-full bg-success"
                  : "size-2 rounded-full bg-muted-foreground/40"
              }
            />
            {working
              ? `En service depuis ${formatTime(clockedInAt)} · ${formatMinutes(elapsedMinutes)}`
              : "Aucun pointage en cours"}
          </p>
        </div>

        <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
          {!working && (
            <Select
              value={workMode}
              onValueChange={(value) => setWorkMode(value as WorkMode)}
              disabled={pending}
            >
              <SelectTrigger
                aria-label="Mode de travail"
                className="w-full sm:w-40"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="office">Bureau</SelectItem>
                <SelectItem value="remote">Télétravail</SelectItem>
              </SelectContent>
            </Select>
          )}

          {disabled ? (
            <Tooltip>
              <TooltipTrigger asChild>{actionButton}</TooltipTrigger>
              <TooltipContent>{tooltipMessage}</TooltipContent>
            </Tooltip>
          ) : (
            actionButton
          )}
        </div>
      </div>

      <p className="mt-4 text-sm text-muted-foreground">
        <MapPinIcon
          aria-hidden
          className="mr-1 inline size-4 align-text-bottom"
        />
        Au bureau ?{" "}
        <Link
          to="/scan"
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          Pointer avec le code de la borne
        </Link>
      </p>

      <dl className="mt-6 grid grid-cols-3 gap-4 border-t border-border pt-5 text-sm">
        <div>
          <dt className="text-muted-foreground">Arrivée</dt>
          <dd className="mt-1 font-medium tabular-nums">
            {clockedInAt ? formatTime(clockedInAt) : "--:--"}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Mode</dt>
          <dd className="mt-1 font-medium">
            {sessionMode === "office"
              ? "Bureau"
              : sessionMode === "remote"
                ? "Télétravail"
                : "-"}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Aujourd'hui</dt>
          <dd className="mt-1 font-medium tabular-nums">
            {formatMinutes(todayMinutes + elapsedMinutes)}
          </dd>
        </div>
      </dl>
    </section>
  );
}
