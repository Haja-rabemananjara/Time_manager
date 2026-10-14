import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";

import type { Role } from "./jwt";
import { getCurrentUser } from "./token-storage";

type RequireAuthProps = {
  children: ReactNode;
  /** Roles allowed on this page. Leave empty for any signed-in user. */
  roles?: Role[];
};

/**
 * Visitors without a valid token go back to the login page;
 * signed-in users without the right role go back to their home page.
 */
export function RequireAuth({ children, roles }: RequireAuthProps) {
  const user = getCurrentUser();
  if (!user) return <Navigate to="/connexion" replace />;
  if (roles && !roles.includes(user.role)) {
    return <Navigate to="/accueil" replace />;
  }
  return children;
}
