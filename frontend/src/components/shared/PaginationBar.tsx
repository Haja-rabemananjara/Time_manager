import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

type PaginationBarProps = {
  label: string;
  hasPrevious: boolean;
  hasNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
};

/** Footer of a paged list: a status label and the two step buttons. */
export function PaginationBar({
  label,
  hasPrevious,
  hasNext,
  onPrevious,
  onNext,
}: Readonly<PaginationBarProps>) {
  return (
    <nav
      aria-label="Pagination"
      className="flex items-center justify-between border-t border-border p-4 text-sm"
    >
      <p role="status" className="text-muted-foreground">
        {label}
      </p>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={!hasPrevious}
          onClick={onPrevious}
        >
          <ChevronLeftIcon aria-hidden />
          Précédent
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!hasNext}
          onClick={onNext}
        >
          Suivant
          <ChevronRightIcon aria-hidden />
        </Button>
      </div>
    </nav>
  );
}
