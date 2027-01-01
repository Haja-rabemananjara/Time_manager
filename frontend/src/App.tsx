import { lazy } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";

import { AppLayout } from "@/components/shared/AppLayout";
import { IdleLogout } from "@/features/auth/components/IdleLogout";
import type { LogoutState } from "@/features/auth/hooks/use-logout";
import { LoginPage } from "@/features/auth/LoginPage";
import { RequireAuth } from "@/features/auth/RequireAuth";
import { getCurrentUser, saveTokens } from "@/features/auth/token-storage";

const HomePage = lazy(() =>
  import("@/features/home/HomePage").then((m) => ({ default: m.HomePage })),
);
const MyClocksPage = lazy(() =>
  import("@/features/clocks/MyClocksPage").then((m) => ({
    default: m.MyClocksPage,
  })),
);
const PlanningPage = lazy(() =>
  import("@/features/planning/PlanningPage").then((m) => ({
    default: m.PlanningPage,
  })),
);
const ManagerPage = lazy(() =>
  import("@/features/manager/ManagerPage").then((m) => ({
    default: m.ManagerPage,
  })),
);
const ReportsPage = lazy(() =>
  import("@/features/reports/ReportsPage").then((m) => ({
    default: m.ReportsPage,
  })),
);
const AssistantPage = lazy(() =>
  import("@/features/assistant/AssistantPage").then((m) => ({
    default: m.AssistantPage,
  })),
);
const UsersPage = lazy(() =>
  import("@/features/users/UsersPage").then((m) => ({ default: m.UsersPage })),
);
const AuditPage = lazy(() =>
  import("@/features/audit/AuditPage").then((m) => ({ default: m.AuditPage })),
);
const FeedbackPage = lazy(() =>
  import("@/features/feedback/FeedbackPage").then((m) => ({
    default: m.FeedbackPage,
  })),
);
const CompanySettingsPage = lazy(() =>
  import("@/features/company-settings/CompanySettingsPage").then((m) => ({
    default: m.CompanySettingsPage,
  })),
);
const AccountPage = lazy(() =>
  import("@/features/account/AccountPage").then((m) => ({
    default: m.AccountPage,
  })),
);
const SettingsPage = lazy(() =>
  import("@/features/settings/SettingsPage").then((m) => ({
    default: m.SettingsPage,
  })),
);
const TeamsListPage = lazy(
  () => import("@/features/teams/pages/TeamsListPage"),
);
const TeamFormPage = lazy(() => import("@/features/teams/pages/TeamFormPage"));

function LoginRoute() {
  const navigate = useNavigate();
  const state = useLocation().state as LogoutState | null;
  if (getCurrentUser()) return <Navigate to="/accueil" replace />;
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
            path="/feedback"
            element={
              <RequireAuth roles={["admin"]}>
                <FeedbackPage />
              </RequireAuth>
            }
          />
          <Route
            path="/parametres-entreprise"
            element={
              <RequireAuth roles={["admin"]}>
                <CompanySettingsPage />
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
