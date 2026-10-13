import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";

import { getAccessToken } from "./token-storage";

/** Sends visitors without a token back to the login page. */
export function RequireAuth({ children }: { children: ReactNode }) {
  if (!getAccessToken()) return <Navigate to="/connexion" replace />;
  return children;
}
