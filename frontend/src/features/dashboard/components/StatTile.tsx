import type { LucideIcon } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";

type StatTileProps = {
  label: string;
  /** Undefined while loading. */
  value: string | undefined;
  hint?: string;
  icon: LucideIcon;
};

export function StatTile({ label, value, hint, icon: Icon }: StatTileProps) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-soft sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm leading-snug text-muted-foreground">{label}</p>
        <Icon
          className="mt-0.5 size-4 shrink-0 text-muted-foreground"
          aria-hidden
        />
      </div>
      {value === undefined ? (
        <Skeleton aria-busy="true" className="mt-3 h-8 w-20" />
      ) : (
        <p className="mt-3 text-2xl font-semibold tracking-tight tabular-nums">
          {value}
        </p>
      )}
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
