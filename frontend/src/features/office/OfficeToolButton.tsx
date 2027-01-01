import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type OfficeToolButtonProps = {
  children: ReactNode;
  onClick: () => void;
  /** Toggle state, exposed with aria-pressed. Omit for a plain action. */
  pressed?: boolean;
  /** Icon-only buttons need an accessible name. */
  iconOnly?: boolean;
  label?: string;
  /** Tooltip with a longer explanation. */
  title?: string;
};

/** Button of the 3D office controls: filters, teams and camera share one look. */
export function OfficeToolButton({
  children,
  onClick,
  pressed,
  iconOnly,
  label,
  title,
}: OfficeToolButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      aria-label={iconOnly ? label : undefined}
      title={title}
      className={cn(
        "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-sm font-medium whitespace-nowrap transition-colors",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        iconOnly && "w-8 justify-center px-0",
        pressed
          ? "border-primary bg-primary text-primary-foreground"
          : "bg-card hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}
