import { Link } from "react-router-dom";

import { targetName, targetPath } from "../describe";
import type { AuditEntry } from "../types";

/** The target by name, as a link when it has a page. Opening it writes nothing. */
export function TargetLink({ entry }: { entry: AuditEntry }) {
  const path = targetPath(entry);
  const name = targetName(entry);
  if (!path) return <span className="font-medium">{name}</span>;
  return (
    <Link
      to={path}
      className="rounded font-medium underline underline-offset-4 hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      {name}
    </Link>
  );
}
