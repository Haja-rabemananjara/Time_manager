import type { ReactNode } from "react";

/**
 * Keeps a long table at a fixed height, with its header visible. Focusable so
 * that it also scrolls with the keyboard; printed in full.
 */
export function ScrollBox({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className="max-h-96 overflow-y-auto focus-visible:outline-2 focus-visible:outline-ring print:max-h-none print:overflow-visible [&_[data-slot=table-container]]:overflow-visible [&_thead]:sticky [&_thead]:top-0 [&_thead]:z-10 [&_thead]:bg-card [&_thead]:shadow-sm"
    >
      {children}
    </div>
  );
}
