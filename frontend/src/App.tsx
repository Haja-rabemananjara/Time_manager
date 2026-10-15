import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useNavigate,
} from "react-router-dom";

import { LoginPage } from "@/features/auth/LoginPage";
import { RequireAuth } from "@/features/auth/RequireAuth";
import { getCurrentUser, saveTokens } from "@/features/auth/token-storage";
import { HomePage } from "@/features/home/HomePage";
import { ManagerPage } from "@/features/manager/ManagerPage";
import TeamFormPage from "@/features/teams/pages/TeamFormPage";
import TeamsListPage from "@/features/teams/pages/TeamsListPage";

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

const TEAM_ROLES = ["manager", "admin"] as const;

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/connexion" element={<LoginRoute />} />
        <Route
          path="/accueil"
          element={
            <RequireAuth>
              <HomePage />
            </RequireAuth>
          }
        />
        <Route
          path="/manager"
          element={
            <RequireAuth roles={["manager", "admin"]}>
              <ManagerPage />
            </RequireAuth>
          }
        />
        <Route
          path="/equipes"
          element={
            <RequireAuth roles={[...TEAM_ROLES]}>
              <TeamsListPage />
            </RequireAuth>
          }
        />
        <Route
          path="/equipes/nouvelle"
          element={
            <RequireAuth roles={[...TEAM_ROLES]}>
              <TeamFormPage />
            </RequireAuth>
          }
        />
        <Route
          path="/equipes/:id/modifier"
          element={
            <RequireAuth roles={[...TEAM_ROLES]}>
              <TeamFormPage />
            </RequireAuth>
          }
        />
        <Route path="*" element={<Navigate to="/accueil" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;