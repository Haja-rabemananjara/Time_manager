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
        <Route path="*" element={<Navigate to="/accueil" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
