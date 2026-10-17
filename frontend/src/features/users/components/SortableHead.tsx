import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from "lucide-react";

import { TableHead } from "@/components/ui/table";
import { cn } from "@/lib/utils";

import type { Sort, SortKey } from "../sorting";

type SortableHeadProps = {
  label: string;
  column: SortKey;
  sort: Sort;
  onSort: (column: SortKey) => void;
  className?: string;
};

/** Table header that sorts the list when clicked. */
export function SortableHead({
  label,
  column,
  sort,
  onSort,
  className,
}: SortableHeadProps) {
  const active = sort.key === column;
  const Icon = !active
    ? ArrowUpDownIcon
    : sort.desc
      ? ArrowDownIcon
      : ArrowUpIcon;
  return (
    <TableHead
      className={className}
      aria-sort={active ? (sort.desc ? "descending" : "ascending") : "none"}
    >
      <button
        type="button"
        onClick={() => onSort(column)}
        className={cn(
          "-ml-1 inline-flex items-center gap-1.5 rounded px-1 py-0.5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
          active && "text-foreground",
        )}
      >
        {label}
        <Icon className={cn("size-3.5", !active && "opacity-40")} aria-hidden />
      </button>
    </TableHead>
  );
}
