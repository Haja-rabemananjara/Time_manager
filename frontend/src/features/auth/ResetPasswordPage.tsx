import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useLocation, useSearchParams } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { AuthLayout } from "./components/AuthLayout";
import { usePasswordReset } from "./hooks/use-password-reset";
import { resetSchema, type ResetValues } from "./schemas";
import { clearTokens } from "./token-storage";

const FIELDS = [
  ["new_password", "Nouveau mot de passe"],
  ["confirm", "Confirmer le mot de passe"],
] as const;

const RESET = {
  title: "Nouveau mot de passe",
  submit: "Changer le mot de passe",
  done: "Votre mot de passe est changé et tous vos appareils sont déconnectés.",
};

const INVITATION = {
  title: "Créer mon mot de passe",
  submit: "Créer mon mot de passe",
  done: "Votre mot de passe est créé. Vous pouvez vous connecter.",
};

/**
 * The page behind the e-mail link: "/nouveau-mot-de-passe#<user>.<token>".
 * A new person comes with "?invitation=1": only the words differ.
 */
export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const texts = params.has("invitation") ? INVITATION : RESET;
  const [uid, token] = useLocation().hash.slice(1).split(".");
  const [step, setStep] = useState<"form" | "done" | "invalid">(
    uid && token ? "form" : "invalid",
  );
  const { resetPassword, isPending } = usePasswordReset();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ResetValues>({
    resolver: zodResolver(resetSchema),
    defaultValues: { new_password: "", confirm: "" },
  });

  async function submit(values: ResetValues) {
    const result = await resetPassword(uid, token, values.new_password);
    if (result.ok) {
      // The server closed every session, this browser's included.
      clearTokens();
      setStep("done");
    } else if (result.invalidLink) {
      setStep("invalid");
    } else {
      setError("new_password", { message: result.message });
    }
  }

  return (
    <AuthLayout
      title={texts.title}
      intro="Il servira à vous connecter à Time Manager."
    >
      {/* Always there, so a screen reader announces the text when it comes. */}
      <div role="status" className="text-sm">
        {step === "done" && <p>{texts.done}</p>}
        {step === "invalid" && (
          <p>Ce lien n'est plus valable : il a expiré ou a déjà servi.</p>
        )}
      </div>

      {step === "form" && (
        <form onSubmit={handleSubmit(submit)} noValidate className="space-y-4">
          {FIELDS.map(([name, label]) => (
            <div key={name} className="space-y-2">
              <Label htmlFor={`reset-${name}`}>{label}</Label>
              <Input
                id={`reset-${name}`}
                type="password"
                autoComplete="new-password"
                className="h-10"
                aria-invalid={Boolean(errors[name])}
                aria-describedby={errors[name] && `reset-${name}-error`}
                {...register(name)}
              />
              {errors[name] && (
                <p
                  id={`reset-${name}-error`}
                  role="alert"
                  className="text-xs text-danger"
                >
                  {errors[name].message}
                </p>
              )}
            </div>
          ))}
          <p className="text-xs text-muted-foreground">
            12 caractères minimum, pas uniquement des chiffres, et différent de
            votre nom.
          </p>
          <Button type="submit" className="h-10 w-full" disabled={isPending}>
            {isPending ? "Enregistrement…" : texts.submit}
          </Button>
        </form>
      )}

      {step === "done" && (
        <Button asChild className="mt-6 h-10 w-full">
          <Link to="/connexion">Se connecter</Link>
        </Button>
      )}
      {step === "invalid" && (
        <Button asChild className="mt-6 h-10 w-full">
          <Link to="/mot-de-passe-oublie">Demander un nouveau lien</Link>
        </Button>
      )}
    </AuthLayout>
  );
}
