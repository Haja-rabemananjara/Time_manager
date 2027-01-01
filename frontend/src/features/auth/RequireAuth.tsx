import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";

import type { Role } from "./jwt";
import { getCurrentUser } from "./token-storage";

type RequireAuthProps = {
  children: ReactNode;
  /** Roles allowed on this page. Leave empty for any signed-in user. */
  roles?: Role[];
};

/**
 * Visitors without a valid token go to the login page, which brings them
 * back here once signed in; signed-in users without the right role go back
 * to their home page.
 */
export function RequireAuth({ children, roles }: RequireAuthProps) {
  const user = getCurrentUser();
  const location = useLocation();
  if (!user) {
    const from = location.pathname + location.search;
    return <Navigate to="/connexion" replace state={{ from }} />;
  }
  if (roles && !roles.includes(user.role)) {
    return <Navigate to="/accueil" replace />;
  }
  return children;
}
