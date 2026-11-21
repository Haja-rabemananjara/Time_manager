import { AlertCircleIcon, InfoIcon } from "lucide-react";

import { cn } from "@/lib/utils";

import type { Alert } from "../api";

const TONES: Record<Alert["severity"], string> = {
  danger: "bg-danger-soft text-danger",
  warning: "bg-warning-soft text-warning",
  info: "bg-info-soft text-info",
};

/** Short list of members or events that need a look. */
export function AttentionList({ alerts }: { alerts: Alert[] }) {
  if (alerts.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        Rien à signaler sur cette période.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-border">
      {alerts.map((alert) => {
        const Icon = alert.severity === "info" ? InfoIcon : AlertCircleIcon;
        return (
          <li
            key={`${alert.kind}-${alert.user.id}-${alert.period_start}`}
            className="flex gap-3 py-3 first:pt-0 last:pb-0"
          >
            <span
              aria-hidden
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-lg",
                TONES[alert.severity],
              )}
            >
              <Icon className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium">{alert.title}</p>
              <p className="text-sm text-muted-foreground">{alert.detail}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
