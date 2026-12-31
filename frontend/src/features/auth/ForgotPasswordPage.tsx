import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { AuthLayout } from "./components/AuthLayout";
import { usePasswordReset } from "./hooks/use-password-reset";
import { forgotSchema, type ForgotValues } from "./schemas";

/** "Mot de passe oublié": asks for a link by e-mail. */
export default function ForgotPasswordPage() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { askLink, isPending } = usePasswordReset();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ForgotValues>({
    resolver: zodResolver(forgotSchema),
    defaultValues: { email: "" },
  });

  async function submit({ email }: ForgotValues) {
    const result = await askLink(email);
    if (result.ok) setSentTo(email);
    else setError("email", { message: result.message });
  }

  return (
    <AuthLayout
      title="Mot de passe oublié"
      intro="Recevez par e-mail un lien pour en choisir un nouveau."
    >
      {/* Always there, so a screen reader announces the text when it comes. */}
      <div role="status">
        {sentTo && (
          <p className="text-sm">
            Si un compte existe pour <strong>{sentTo}</strong>, un e-mail vient
            de partir. Le lien est valable 30 minutes et ne sert qu'une fois.
            Pensez à regarder dans les courriers indésirables.
          </p>
        )}
      </div>

      {!sentTo && (
        <form onSubmit={handleSubmit(submit)} noValidate className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="forgot-email">Adresse e-mail</Label>
            <Input
              id="forgot-email"
              type="email"
              autoComplete="email"
              className="h-10"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email && "forgot-email-error"}
              {...register("email")}
            />
            {errors.email && (
              <p
                id="forgot-email-error"
                role="alert"
                className="text-xs text-danger"
              >
                {errors.email.message}
              </p>
            )}
          </div>
          <Button type="submit" className="h-10 w-full" disabled={isPending}>
            {isPending ? "Envoi…" : "Envoyer le lien"}
          </Button>
        </form>
      )}

      <Button asChild variant="ghost" className="mt-4 w-full">
        <Link to="/connexion">Revenir à la connexion</Link>
      </Button>
    </AuthLayout>
  );
}
