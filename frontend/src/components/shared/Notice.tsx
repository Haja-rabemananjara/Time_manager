import { OctagonAlertIcon, TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { cn } from "@/lib/utils";

const TONES = {
  warning: {
    icon: TriangleAlertIcon,
    box: "border-warning/50 bg-warning-soft",
    mark: "text-warning",
  },
  danger: {
    icon: OctagonAlertIcon,
    box: "border-danger/40 bg-danger-soft",
    mark: "text-danger",
  },
};

type NoticeProps = {
  /** warning: think twice. danger: this cannot be undone. */
  tone: keyof typeof TONES;
  title: string;
  children: ReactNode;
  className?: string;
};

/**
 * A warning that stays on screen while it holds. It is a note, not an alert:
 * screen readers read it in place instead of interrupting the person.
 */
export function Notice({ tone, title, children, className }: NoticeProps) {
  const { icon: Icon, box, mark } = TONES[tone];
  return (
    <Alert role="note" className={cn(box, className)}>
      <Icon aria-hidden className={mark} />
      <AlertTitle className="text-foreground">{title}</AlertTitle>
      <AlertDescription className="text-foreground/80">
        {children}
      </AlertDescription>
    </Alert>
  );
}
