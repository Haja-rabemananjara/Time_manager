import { OctagonAlertIcon, TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { cn } from "@/lib/utils";

const TONES = {
  warning: {
    icon: TriangleAlertIcon,
    box: "border-warning/50 bg-warning-soft",
  },
  danger: {
    icon: OctagonAlertIcon,
    box: "border-danger/40 bg-danger-soft",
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
  const { icon: Icon, box } = TONES[tone];
  return (
    <Alert role="note" className={cn(box, className)}>
      {/* Alert draws icons in the text colour: dark on the soft tone, easy to read. */}
      <Icon aria-hidden />
      <AlertTitle className="text-foreground">{title}</AlertTitle>
      <AlertDescription className="text-foreground/80">
        {children}
      </AlertDescription>
    </Alert>
  );
}
