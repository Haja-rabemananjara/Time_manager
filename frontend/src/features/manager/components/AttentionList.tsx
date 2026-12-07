import { AlertCircleIcon, InfoIcon } from "lucide-react";

import { cn } from "@/lib/utils";

import type { Alert } from "../api";

const TONES: Record<Alert["severity"], string> = {
  danger: "bg-danger-soft text-danger",
  warning: "bg-warning-soft text-warning",
  info: "bg-info-soft text-info",
};

type Group = { title: string; severity: Alert["severity"]; details: string[] };

/** Alerts sharing a title in one block, in the order the server sent them.

The server writes one title per rule and names the person in the detail, so an
ungrouped list repeats the same heading once per member.
*/
function groupByTitle(alerts: Alert[]): Group[] {
  const groups = new Map<string, Group>();
  for (const alert of alerts) {
    const group = groups.get(alert.title);
    if (group) {
      group.details.push(alert.detail);
    } else {
      groups.set(alert.title, {
        title: alert.title,
        severity: alert.severity,
        details: [alert.detail],
      });
    }
  }
  return [...groups.values()];
}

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
      {groupByTitle(alerts).map(({ title, severity, details }) => {
        const Icon = severity === "info" ? InfoIcon : AlertCircleIcon;
        return (
          <li key={title} className="flex gap-3 py-3 first:pt-0 last:pb-0">
            <span
              aria-hidden
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-lg",
                TONES[severity],
              )}
            >
              <Icon className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium">
                {title}
                {details.length > 1 && (
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    {details.length} personnes
                  </span>
                )}
              </p>
              <ul className="text-sm text-muted-foreground">
                {details.map((detail) => (
                  <li key={detail}>{detail}</li>
                ))}
              </ul>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
