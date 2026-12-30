import { PresenceDot } from "@/components/shared/PresenceDot";
import { zodResolver } from "@hookform/resolvers/zod";
import { RefreshCwIcon } from "lucide-react";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { ROLE_LABELS } from "@/features/auth/jwt";
import {
  POLE_LABELS,
  fullName,
  userInitials,
  type User,
} from "@/features/users/types";
import { formatInstant } from "@/lib/day";

import { ContractSection } from "./components/ContractSection";
import { DeleteAccountSection } from "./components/DeleteAccountSection";
import { useChangePassword } from "./hooks/use-change-password";
import { useMe } from "./hooks/use-me";
import {
  passwordSchema,
  profileSchema,
  type PasswordValues,
  type ProfileValues,
} from "./schemas";

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="text-xs text-danger">
      {message}
    </p>
  );
}

function ProfileForm({
  me,
  onSave,
}: {
  me: User;
  onSave: (values: ProfileValues) => Promise<User>;
}) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      first_name: me.first_name,
      last_name: me.last_name,
      phone: me.phone,
    },
  });

  useEffect(() => {
    reset({
      first_name: me.first_name,
      last_name: me.last_name,
      phone: me.phone,
    });
  }, [me, reset]);

  async function submit(values: ProfileValues) {
    try {
      await onSave(values);
      toast.success("Vos informations ont été enregistrées.");
    } catch {
      toast.error("L'enregistrement n'a pas abouti. Réessayez.");
    }
  }

  return (
    <form
      onSubmit={handleSubmit(submit)}
      noValidate
      className="grid gap-4 sm:grid-cols-2"
    >
      {(
        [
          ["first_name", "Prénom", "given-name"],
          ["last_name", "Nom", "family-name"],
          ["phone", "Téléphone (facultatif)", "tel"],
        ] as const
      ).map(([name, label, autoComplete]) => (
        <div key={name} className="space-y-1.5">
          <Label htmlFor={`me-${name}`}>{label}</Label>
          <Input
            id={`me-${name}`}
            autoComplete={autoComplete}
            aria-invalid={Boolean(errors[name])}
            aria-describedby={errors[name] ? `me-${name}-error` : undefined}
            {...register(name)}
          />
          <FieldError id={`me-${name}-error`} message={errors[name]?.message} />
        </div>
      ))}
      <div className="space-y-1.5">
        <Label htmlFor="me-email">Adresse e-mail</Label>
        <Input id="me-email" value={me.email} disabled readOnly />
        <p className="text-xs text-muted-foreground">
          Seul un administrateur peut la modifier.
        </p>
      </div>
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" disabled={!isDirty || isSubmitting}>
          {isSubmitting ? "Enregistrement…" : "Enregistrer"}
        </Button>
      </div>
    </form>
  );
}

function PasswordForm() {
  const { changePassword, isPending } = useChangePassword();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<PasswordValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { old_password: "", new_password: "", confirm: "" },
  });

  async function submit(values: PasswordValues) {
    const result = await changePassword(
      values.old_password,
      values.new_password,
    );
    if (result.ok) {
      reset();
      toast.success(
        "Votre mot de passe a été modifié. Vos autres appareils sont déconnectés.",
      );
    } else if (result.field) {
      setError(result.field, { message: result.message });
    } else {
      toast.error(result.message);
    }
  }

  const fields = [
    ["old_password", "Mot de passe actuel", "current-password"],
    ["new_password", "Nouveau mot de passe", "new-password"],
    ["confirm", "Confirmer le nouveau mot de passe", "new-password"],
  ] as const;

  return (
    <form onSubmit={handleSubmit(submit)} noValidate className="grid gap-4">
      {fields.map(([name, label, autoComplete]) => (
        <div key={name} className="space-y-1.5">
          <Label htmlFor={`pwd-${name}`}>{label}</Label>
          <Input
            id={`pwd-${name}`}
            type="password"
            autoComplete={autoComplete}
            aria-invalid={Boolean(errors[name])}
            aria-describedby={errors[name] ? `pwd-${name}-error` : undefined}
            {...register(name)}
          />
          <FieldError
            id={`pwd-${name}-error`}
            message={errors[name]?.message}
          />
        </div>
      ))}
      <p className="text-xs text-muted-foreground">
        12 caractères minimum, pas uniquement des chiffres, et différent de
        votre nom.
      </p>
      <div className="flex justify-end">
        <Button type="submit" variant="outline" disabled={isPending}>
          {isPending ? "Modification…" : "Changer le mot de passe"}
        </Button>
      </div>
    </form>
  );
}

/** "Mon profil": personal details, password and account deletion (issue #45). */
export function AccountPage() {
  const { state, reload, updateMe } = useMe();

  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Mon profil</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Vos informations personnelles et la sécurité de votre compte.
        </p>
      </header>

      {state.status === "loading" && (
        <div className="grid gap-6 lg:grid-cols-[280px_1fr]" aria-busy="true">
          <Skeleton className="h-64 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
      )}

      {state.status === "error" && (
        <div className="rounded-xl border border-border bg-card p-10 text-center shadow-soft">
          <p className="font-medium">Votre profil n'a pas pu être chargé.</p>
          <Button variant="outline" className="mt-4" onClick={reload}>
            <RefreshCwIcon aria-hidden />
            Réessayer
          </Button>
        </div>
      )}

      {state.status === "ready" && (
        <div className="grid items-start gap-6 lg:grid-cols-[280px_1fr]">
          <aside className="rounded-xl border border-border bg-card p-6 text-center shadow-soft">
            <span
              aria-hidden
              className="relative mx-auto flex size-20 items-center justify-center rounded-full bg-primary-soft text-2xl font-semibold text-primary"
            >
              {userInitials(state.me)}
              <PresenceDot
                userId={state.me.id}
                className="right-1 bottom-1 size-4"
              />
            </span>
            <p className="mt-4 text-lg font-semibold">{fullName(state.me)}</p>
            <p className="truncate text-sm text-muted-foreground">
              {state.me.email}
            </p>
            <dl className="mt-6 space-y-3 border-t border-border pt-5 text-left text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Rôle</dt>
                <dd className="font-medium">{ROLE_LABELS[state.me.role]}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Département</dt>
                <dd className="font-medium">
                  {state.me.pole ? POLE_LABELS[state.me.pole] : "Aucun"}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Arrivée</dt>
                <dd className="font-medium">
                  {formatInstant(state.me.date_joined, {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </dd>
              </div>
            </dl>
          </aside>

          <div className="space-y-6">
            <section className="rounded-xl border border-border bg-card p-6 shadow-soft">
              <h2 className="text-base font-semibold">
                Informations personnelles
              </h2>
              <p className="mt-1 mb-5 text-sm text-muted-foreground">
                Ces informations sont visibles par votre manager.
              </p>
              <ProfileForm me={state.me} onSave={updateMe} />
            </section>

            <ContractSection userId={state.me.id} />

            <section className="rounded-xl border border-border bg-card p-6 shadow-soft">
              <h2 className="text-base font-semibold">Mot de passe</h2>
              <p className="mt-1 mb-5 text-sm text-muted-foreground">
                Choisissez un mot de passe que vous n'utilisez nulle part
                ailleurs. Vos autres appareils devront se reconnecter.
              </p>
              <PasswordForm />
            </section>

            <DeleteAccountSection email={state.me.email} />
          </div>
        </div>
      )}
    </div>
  );
}
