import { RefreshCwIcon, TriangleAlertIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

type ErrorStateProps = {
  title: string;
  hint?: string;
  onRetry: () => void;
};

/** Shown in place of a list that could not be loaded, with a retry button. */
export function ErrorState({
  title,
  hint,
  onRetry,
}: Readonly<ErrorStateProps>) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <span className="flex size-10 items-center justify-center rounded-full bg-danger-soft text-danger">
        <TriangleAlertIcon className="size-5" aria-hidden />
      </span>
      <p className="mt-3 font-medium">{title}</p>
      {hint && <p className="mt-1 text-sm text-muted-foreground">{hint}</p>}
      <Button variant="outline" className="mt-4" onClick={onRetry}>
        <RefreshCwIcon aria-hidden />
        Réessayer
      </Button>
    </div>
  );
}
