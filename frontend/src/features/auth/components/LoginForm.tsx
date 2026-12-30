import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowRightIcon,
  CircleAlertIcon,
  EyeIcon,
  EyeOffIcon,
  Loader2Icon,
  LockKeyholeIcon,
  MailIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import microsoftLogo from "@/assets/microsoft.svg";

import { loginSchema, type LoginValues } from "../schemas";
import { isMfaChallenge, useLogin, type LoginTokens } from "../hooks/use-login";
import { useMicrosoftLogin } from "../hooks/use-microsoft-login";
import { isMicrosoftLoginEnabled } from "../microsoft";
import { MfaStep } from "./MfaStep";

type LoginFormProps = {
  onSuccess: (tokens: LoginTokens, remember: boolean) => void;
};

const inputClass = "h-10 pl-10";
const iconClass =
  "pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground";

export function LoginForm({ onSuccess }: LoginFormProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [challenge, setChallenge] = useState<{
    token: string;
    remember: boolean;
  } | null>(null);
  const { login, isPending, error: loginError } = useLogin();
  const microsoft = useMicrosoftLogin();
  const error = loginError ?? microsoft.error;
  const {
    register,
    handleSubmit,
    control,
    getValues,
    formState: { errors },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "", remember: false },
  });

  async function onSubmit(values: LoginValues) {
    const result = await login(values);
    if (!result) return;
    if (isMfaChallenge(result)) {
      setChallenge({ token: result.mfa_token, remember: values.remember });
      return;
    }
    onSuccess(result, values.remember);
  }

  async function onMicrosoftLogin() {
    const tokens = await microsoft.login();
    if (tokens) onSuccess(tokens, getValues("remember"));
  }

  if (challenge) {
    return (
      <MfaStep
        mfaToken={challenge.token}
        remember={challenge.remember}
        onSuccess={onSuccess}
        onBack={() => setChallenge(null)}
      />
    );
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="space-y-4 lg:space-y-5"
    >
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-danger/20 bg-danger-soft px-3.5 py-3 text-sm text-danger"
        >
          <CircleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>{error}</p>
        </div>
      )}

      {isMicrosoftLoginEnabled() && (
        <>
          <Button
            type="button"
            variant="outline"
            className="h-10 w-full"
            disabled={isPending || microsoft.isPending}
            onClick={onMicrosoftLogin}
          >
            {microsoft.isPending ? (
              <Loader2Icon className="animate-spin" aria-hidden />
            ) : (
              <img src={microsoftLogo} alt="" className="size-4" />
            )}
            Continuer avec Microsoft
          </Button>

          <div className="flex items-center gap-4" role="presentation">
            <span className="h-px flex-1 bg-border" />
            <span className="text-xs text-muted-foreground">
              ou avec votre e-mail
            </span>
            <span className="h-px flex-1 bg-border" />
          </div>
        </>
      )}

      <div className="space-y-2">
        <Label htmlFor="email">Adresse e-mail</Label>
        <div className="relative">
          <MailIcon className={iconClass} aria-hidden />
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="prenom.nom@primebank.fr"
            className={inputClass}
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? "email-error" : undefined}
            {...register("email")}
          />
        </div>
        {errors.email && (
          <p id="email-error" className="text-xs text-danger">
            {errors.email.message}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="password">Mot de passe</Label>
        <div className="relative">
          <LockKeyholeIcon className={iconClass} aria-hidden />
          <Input
            id="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            className={`${inputClass} pr-10`}
            aria-invalid={Boolean(errors.password)}
            aria-describedby={errors.password ? "password-error" : undefined}
            {...register("password")}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            // Centred with margins, not a transform: the button's active state also
            // translates, and the jump moved it away from the cursor in Firefox.
            className="absolute inset-y-0 right-1.5 my-auto text-muted-foreground"
            onClick={() => setShowPassword((visible) => !visible)}
            aria-label={
              showPassword
                ? "Masquer le mot de passe"
                : "Afficher le mot de passe"
            }
            aria-pressed={showPassword}
          >
            {showPassword ? <EyeOffIcon /> : <EyeIcon />}
          </Button>
        </div>
        {errors.password && (
          <p id="password-error" className="text-xs text-danger">
            {errors.password.message}
          </p>
        )}
      </div>

      <div className="flex items-center gap-2.5">
        <Controller
          name="remember"
          control={control}
          render={({ field }) => (
            <Checkbox
              id="remember"
              checked={field.value}
              onCheckedChange={(checked) => field.onChange(checked === true)}
            />
          )}
        />
        <Label htmlFor="remember" className="font-normal text-muted-foreground">
          Rester connecté sur cet appareil
        </Label>
      </div>

      <Button
        type="submit"
        disabled={isPending || microsoft.isPending}
        className="h-10 w-full bg-linear-to-b from-primary to-primary-hover shadow-soft transition-all duration-150 hover:-translate-y-px hover:from-primary-hover hover:shadow-card"
      >
        {isPending ? (
          <>
            <Loader2Icon className="animate-spin" aria-hidden />
            Connexion en cours…
          </>
        ) : (
          <>
            Se connecter
            <ArrowRightIcon aria-hidden />
          </>
        )}
      </Button>
    </form>
  );
}
