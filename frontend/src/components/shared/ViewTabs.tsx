import { Link, useLocation } from "react-router-dom";

import { cn } from "@/lib/utils";

export type ViewTab = {
  value: string;
  label: string;
  /** Query string of this view, "" for the default one. */
  search: string;
};

/** The one way a page offers its views: underlined tabs that are real links.

A view worth announcing deserves an address, so each tab is a link: it can be
opened in another tab, copied, and the Back button works.
*/
export function ViewTabs({
  label,
  value,
  tabs,
  onNavigate,
}: {
  label: string;
  value: string;
  tabs: ViewTab[];
  onNavigate?: () => void;
}) {
  const { pathname } = useLocation();
  return (
    <nav aria-label={label} className="flex gap-6 border-b border-border">
      {tabs.map((tab) => (
        <Link
          key={tab.value}
          to={{ pathname, search: tab.search }}
          onClick={onNavigate}
          aria-current={tab.value === value ? "page" : undefined}
          className={cn(
            "-mb-px border-b-2 py-3 text-sm transition-colors",
            tab.value === value
              ? "border-primary font-medium text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
