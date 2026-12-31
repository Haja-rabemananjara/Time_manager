import { Link } from "react-router-dom";

import { Notice } from "@/components/shared/Notice";

import { AuthLayout } from "./components/AuthLayout";
import { LoginForm } from "./components/LoginForm";
import type { LoginTokens } from "./hooks/use-login";
import { IDLE_MINUTES } from "./idle";

type LoginPageProps = {
  onLoggedIn?: (tokens: LoginTokens, remember: boolean) => void;
  /** The last session ended for inactivity. */
  expired?: boolean;
};

export function LoginPage({
  onLoggedIn = () => {},
  expired = false,
}: LoginPageProps) {
  return (
    <AuthLayout
      title="Connexion"
      intro="Accédez à votre espace avec vos identifiants PrimeBank."
    >
      {expired && (
        <Notice tone="warning" title="Session terminée" className="mb-6">
          Vous avez été déconnecté(e) après {IDLE_MINUTES} minutes sans
          activité. Reconnectez-vous pour continuer.
        </Notice>
      )}

      <LoginForm onSuccess={onLoggedIn} />

      <p className="mt-6 text-center text-sm">
        <Link
          to="/mot-de-passe-oublie"
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          Mot de passe oublié ?
        </Link>
      </p>
      <p className="mt-4 text-center text-xs text-muted-foreground">
        Un autre problème d'accès ? Contactez le support informatique.
      </p>
    </AuthLayout>
  );
}
