import { useQueryClient } from "@tanstack/react-query";
import { lazy, useEffect, type ComponentType } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";

import { AppLayout } from "@/components/shared/AppLayout";
import { OutsideNavigation } from "@/components/shared/OutsideNavigation";
import { IdleLogout } from "@/features/auth/components/IdleLogout";
import type { LogoutState } from "@/features/auth/hooks/use-logout";
import { LoginPage } from "@/features/auth/LoginPage";
import { RequireAuth } from "@/features/auth/RequireAuth";
import { getCurrentUser, saveTokens } from "@/features/auth/token-storage";
import { PAGE_LOADERS, type PagePath } from "@/lib/pages";

const page = <K extends string>(path: PagePath, name: K) =>
  lazy(() =>
    PAGE_LOADERS[path]().then((module) => ({
      default: (module as Record<K, ComponentType>)[name],
    })),
  );

const HomePage = page("/accueil", "HomePage");
const MyClocksPage = page("/pointages", "MyClocksPage");
const PlanningPage = page("/planning", "PlanningPage");
const RequestsPage = page("/demandes", "RequestsPage");
const OfficePage = page("/bureau", "OfficePage");
const ManagerPage = page("/manager", "ManagerPage");
const ReportsPage = page("/rapports", "ReportsPage");
const AssistantPage = page("/assistant", "AssistantPage");
const UsersPage = page("/utilisateurs", "UsersPage");
const AuditPage = page("/audit", "AuditPage");
const ClosingPage = page("/cloture", "ClosingPage");
const FeedbackPage = page("/feedback", "FeedbackPage");
const AccountPage = page("/profil", "AccountPage");
const SettingsPage = page("/parametres", "SettingsPage");
const TeamsListPage = page("/equipes", "default");
const TeamFormPage = lazy(() => import("@/features/teams/pages/TeamFormPage"));

function LoginRoute() {
  const navigate = useNavigate();
  const state = useLocation().state as LogoutState | null;
  const queryClient = useQueryClient();
  const signedIn = getCurrentUser() !== null;

  // The page is not reloaded between two sessions: without this, the next
  // person would see the data kept for the previous one.
  useEffect(() => {
    if (!signedIn) queryClient.clear();
  }, [signedIn, queryClient]);

  if (signedIn) return <Navigate to="/accueil" replace />;
  return (
    <LoginPage
      expired={state?.reason === "idle"}
      onLoggedIn={(tokens, remember) => {
        saveTokens(tokens, remember);
        navigate("/accueil", { replace: true });
      }}
    />
  );
}

function App() {
  return (
    <BrowserRouter>
      <OutsideNavigation />
      <Routes>
        <Route path="/connexion" element={<LoginRoute />} />
        <Route
          element={
            <RequireAuth>
              <IdleLogout />
              <AppLayout />
            </RequireAuth>
          }
        >
          <Route path="/accueil" element={<HomePage />} />
          <Route path="/pointages" element={<MyClocksPage />} />
          <Route path="/planning" element={<PlanningPage />} />
          <Route path="/demandes" element={<RequestsPage />} />
          <Route path="/bureau" element={<OfficePage />} />
          <Route
            path="/manager"
            element={
              <RequireAuth roles={["manager"]}>
                <ManagerPage />
              </RequireAuth>
            }
          />
          <Route
            path="/equipes"
            element={
              <RequireAuth roles={["admin"]}>
                <TeamsListPage />
              </RequireAuth>
            }
          />
          <Route
            path="/equipes/nouvelle"
            element={
              <RequireAuth roles={["admin"]}>
                <TeamFormPage />
              </RequireAuth>
            }
          />
          <Route
            path="/equipes/:id/modifier"
            element={
              <RequireAuth roles={["manager", "admin"]}>
                <TeamFormPage />
              </RequireAuth>
            }
          />
          <Route
            path="/utilisateurs"
            element={
              <RequireAuth roles={["admin"]}>
                <UsersPage />
              </RequireAuth>
            }
          />
          <Route
            path="/audit"
            element={
              <RequireAuth roles={["admin"]}>
                <AuditPage />
              </RequireAuth>
            }
          />
          <Route
            path="/cloture"
            element={
              <RequireAuth roles={["admin"]}>
                <ClosingPage />
              </RequireAuth>
            }
          />
          <Route
            path="/feedback"
            element={
              <RequireAuth roles={["admin"]}>
                <FeedbackPage />
              </RequireAuth>
            }
          />
          <Route
            path="/rapports"
            element={
              <RequireAuth roles={["manager", "admin"]}>
                <ReportsPage />
              </RequireAuth>
            }
          />
          <Route
            path="/assistant"
            element={
              <RequireAuth roles={["manager", "admin"]}>
                <AssistantPage />
              </RequireAuth>
            }
          />
          <Route path="/profil" element={<AccountPage />} />
          <Route path="/parametres" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/accueil" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
