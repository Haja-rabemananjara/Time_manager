import { QueryClientProvider } from "@tanstack/react-query";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useNavigate,
} from "react-router-dom";

import { AccountPage } from "@/features/account/AccountPage";
import { AppLayout } from "@/components/shared/AppLayout";
import { LoginPage } from "@/features/auth/LoginPage";
import { RequireAuth } from "@/features/auth/RequireAuth";
import { getCurrentUser, saveTokens } from "@/features/auth/token-storage";
import { HomePage } from "@/features/home/HomePage";
import { ManagerPage } from "@/features/manager/ManagerPage";
import { ReportsPage } from "@/features/reports/ReportsPage";
import TeamFormPage from "@/features/teams/pages/TeamFormPage";
import TeamsListPage from "@/features/teams/pages/TeamsListPage";
import { UsersPage } from "@/features/users/UsersPage";
import { PlanningPage } from "./features/planning/PlanningPage";
import { queryClient } from "./lib/query-client";

function LoginRoute() {
  const navigate = useNavigate();
  if (getCurrentUser()) return <Navigate to="/accueil" replace />;
  return (
    <LoginPage
      onLoggedIn={(tokens, remember) => {
        saveTokens(tokens, remember);
        navigate("/accueil", { replace: true });
      }}
    />
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/connexion" element={<LoginRoute />} />
          <Route
            element={
              <RequireAuth>
                <AppLayout />
              </RequireAuth>
            }
          >
            <Route path="/accueil" element={<HomePage />} />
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
                <RequireAuth roles={["manager", "admin"]}>
                  <TeamsListPage />
                </RequireAuth>
              }
            />
            <Route
              path="/equipes/nouvelle"
              element={
                <RequireAuth roles={["manager", "admin"]}>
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
              path="/rapports"
              element={
                <RequireAuth roles={["manager", "admin"]}>
                  <ReportsPage />
                </RequireAuth>
              }
            />
            <Route path="/profil" element={<AccountPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/accueil" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
