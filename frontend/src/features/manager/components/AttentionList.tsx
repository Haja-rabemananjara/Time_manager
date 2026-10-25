import { AlertCircleIcon, InfoIcon } from "lucide-react";

import { cn } from "@/lib/utils";

import type { Attention } from "../insights";

const TONES: Record<Attention["tone"], string> = {
  danger: "bg-danger-soft text-danger",
  warning: "bg-warning-soft text-warning",
  info: "bg-info-soft text-info",
};

/** Short list of members or events that need a look. */
export function AttentionList({ points }: { points: Attention[] }) {
  if (points.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        Rien à signaler sur cette période.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-border">
      {points.map((point) => {
        const Icon = point.tone === "info" ? InfoIcon : AlertCircleIcon;
        return (
          <li key={point.id} className="flex gap-3 py-3 first:pt-0 last:pb-0">
            <span
              aria-hidden
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-lg",
                TONES[point.tone],
              )}
            >
              <Icon className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium">{point.title}</p>
              <p className="text-sm text-muted-foreground">{point.detail}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
