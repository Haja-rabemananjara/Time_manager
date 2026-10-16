import { LogInIcon, LogOutIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

import { formatMinutes, formatTime } from "../format";

type ClockCardProps = {
  now: Date;
  clockedInAt: string | null;
  breakLabel: string | null;
  todayMinutes: number;
};

/** Today's status and the clock in / clock out button. */
export function ClockCard({
  now,
  clockedInAt,
  breakLabel,
  todayMinutes,
}: ClockCardProps) {
  const working = clockedInAt !== null;
  const time = now.toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
  });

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
              ? `En service depuis ${formatTime(clockedInAt)}`
              : "Vous n'avez pas encore pointé aujourd'hui"}
          </p>
        </div>

        <Tooltip>
          <TooltipTrigger asChild>
            {/* The span keeps the tooltip working on a disabled button. */}
            <span tabIndex={0} className="inline-flex">
              <Button size="lg" disabled className="w-full sm:w-auto">
                {working ? (
                  <LogOutIcon aria-hidden />
                ) : (
                  <LogInIcon aria-hidden />
                )}
                {working ? "Pointer mon départ" : "Pointer mon arrivée"}
              </Button>
            </span>
          </TooltipTrigger>
          <TooltipContent>
            Le pointage sera disponible prochainement.
          </TooltipContent>
        </Tooltip>
      </div>

      <dl className="mt-6 grid grid-cols-3 gap-4 border-t border-border pt-5 text-sm">
        <div>
          <dt className="text-muted-foreground">Arrivée</dt>
          <dd className="mt-1 font-medium tabular-nums">
            {clockedInAt ? formatTime(clockedInAt) : "--:--"}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Pause</dt>
          <dd className="mt-1 font-medium tabular-nums">
            {breakLabel ?? "Aucune"}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Aujourd'hui</dt>
          <dd className="mt-1 font-medium tabular-nums">
            {formatMinutes(todayMinutes)}
          </dd>
        </div>
      </dl>
    </section>
  );
}
