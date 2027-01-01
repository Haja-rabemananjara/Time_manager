import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";

import { Notice } from "@/components/shared/Notice";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ROLE_LABELS, type Role } from "@/features/auth/jwt";

import { ApiError } from "../hooks/use-user-actions";
import { generatePassword } from "../password";
import { userFormSchema, type UserFormValues } from "../schemas";
import { POLE_LABELS, type Pole, type User } from "../types";

const NO_POLE = "none";

type UserFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** User to edit; leave empty to create one. */
  user?: User | null;
  /** Role of the person filling the form: only admins choose roles. */
  actorRole: Role;
  onSubmit: (values: UserFormValues) => Promise<unknown>;
  isPending: boolean;
};

/** What the new role changes, said once the admin picks it. */
function roleChange(user: User, next: Role): string {
  return `${roleEffect(user, next)} ${user.first_name} en sera prévenu(e).`;
}

function roleEffect(user: User, next: Role): string {
  const move = `${user.first_name} passera de ${ROLE_LABELS[user.role]} à ${ROLE_LABELS[next]}.`;
  if (next === "admin") {
    return `${move} Un administrateur gère tous les comptes et les équipes, et lit le journal d'audit.`;
  }
  if (user.role === "admin") {
    return `${move} Il ou elle perdra l'accès à l'administration.`;
  }
  if (next === "manager") {
    return `${move} Un manager valide le télétravail et suit les heures de son équipe.`;
  }
  return `${move} Il ou elle ne pourra plus valider le télétravail ni suivre une équipe.`;
}

function defaultsFor(user?: User | null): UserFormValues {
  return {
    first_name: user?.first_name ?? "",
    last_name: user?.last_name ?? "",
    email: user?.email ?? "",
    phone: user?.phone ?? "",
    role: user?.role ?? "employee",
    pole: user?.pole ?? "",
    password: "",
  };
}

export function UserFormDialog({
  open,
  onOpenChange,
  user,
  actorRole,
  onSubmit,
  isPending,
}: UserFormDialogProps) {
  const isEdit = Boolean(user);
  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    setValue,
    formState: { errors },
  } = useForm<UserFormValues>({
    resolver: zodResolver(userFormSchema),
    defaultValues: defaultsFor(user),
  });

  const role = useWatch({ control, name: "role" });

  const email = useWatch({ control, name: "email" });
  const newEmail =
    user && email.trim().toLowerCase() !== user.email.toLowerCase();

  useEffect(() => {
    if (open) reset(defaultsFor(user));
  }, [open, user, reset]);

  function fillPassword() {
    setValue("password", generatePassword(), {
      shouldDirty: true,
      shouldValidate: true,
    });
    setShowPassword(true);
  }

  function changeOpen(next: boolean) {
    if (!next) {
      setFormError(null);
      setShowPassword(false);
    }
    onOpenChange(next);
  }

  async function submit(values: UserFormValues) {
    setFormError(null);
    try {
      await onSubmit(values);
      changeOpen(false);
    } catch (error) {
      if (error instanceof ApiError) {
        for (const [field, message] of Object.entries(error.fields)) {
          setError(field as keyof UserFormValues, { message });
        }
        setFormError(error.message);
      } else {
        setFormError("Le serveur n'a pas pu enregistrer. Réessayez.");
      }
    }
  }

  const field = (
    name: keyof UserFormValues,
    label: string,
    props: React.ComponentProps<typeof Input> = {},
  ) => (
    <div className="space-y-1.5">
      <Label htmlFor={`user-${name}`}>{label}</Label>
      <Input
        id={`user-${name}`}
        aria-invalid={Boolean(errors[name])}
        aria-describedby={errors[name] ? `user-${name}-error` : undefined}
        {...props}
        {...register(name)}
      />
      {errors[name] && (
        <p id={`user-${name}-error`} className="text-xs text-danger">
          {errors[name]?.message}
        </p>
      )}
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {isEdit ? "Modifier l'utilisateur" : "Ajouter un utilisateur"}
          </DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Les changements s'appliquent dès l'enregistrement."
              : "La personne sera prévenue par e-mail de la création de son compte."}
          </DialogDescription>
        </DialogHeader>

        <form
          id="user-form"
          onSubmit={handleSubmit(submit)}
          noValidate
          className="grid gap-4 sm:grid-cols-2"
        >
          {field("first_name", "Prénom", { autoComplete: "off" })}
          {field("last_name", "Nom", { autoComplete: "off" })}
          <div className="sm:col-span-2">
            {field("email", "Adresse e-mail", {
              type: "email",
              disabled: isEdit && actorRole !== "admin",
              autoComplete: "off",
            })}
            {newEmail && (
              <Notice
                tone="warning"
                title="Changement d'adresse"
                className="mt-2"
              >
                {user.first_name} se connectera avec cette adresse, qui doit
                être celle de son compte Microsoft. Prévenez la personne : aucun
                message ne lui est envoyé.
              </Notice>
            )}
          </div>
          {!isEdit && (
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="user-password">
                Mot de passe initial (facultatif)
              </Label>
              <div className="flex gap-2">
                <Input
                  id="user-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={
                    errors.password
                      ? "user-password-error user-password-hint"
                      : "user-password-hint"
                  }
                  {...register("password")}
                />
                <Button type="button" variant="outline" onClick={fillPassword}>
                  Générer
                </Button>
              </div>
              {errors.password && (
                <p id="user-password-error" className="text-xs text-danger">
                  {errors.password.message}
                </p>
              )}
              <p
                id="user-password-hint"
                className="text-xs text-muted-foreground"
              >
                Laissez vide : la personne reçoit par e-mail un lien pour créer
                son mot de passe, ou se connecte avec son compte Microsoft. Si
                vous en choisissez un (12 caractères minimum),
                transmettez-le-lui : elle pourra le changer depuis « Mon profil
                ».
              </p>
            </div>
          )}
          {field("phone", "Téléphone (facultatif)", { type: "tel" })}

          <div className="space-y-1.5">
            <Label htmlFor="user-pole">Département</Label>
            <Controller
              control={control}
              name="pole"
              render={({ field: pole }) => (
                <Select
                  value={pole.value || NO_POLE}
                  onValueChange={(value) =>
                    pole.onChange(value === NO_POLE ? "" : (value as Pole))
                  }
                >
                  <SelectTrigger id="user-pole" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_POLE}>Aucun</SelectItem>
                    {Object.entries(POLE_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          {actorRole === "admin" && (
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="user-role">Rôle</Label>
              <Controller
                control={control}
                name="role"
                render={({ field: role }) => (
                  <Select value={role.value} onValueChange={role.onChange}>
                    <SelectTrigger id="user-role" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(ROLE_LABELS) as Role[]).map((value) => (
                        <SelectItem key={value} value={value}>
                          {ROLE_LABELS[value]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {user && role !== user.role && (
                <Notice
                  tone="warning"
                  title="Changement de rôle"
                  className="mt-2"
                >
                  {roleChange(user, role)}
                </Notice>
              )}
            </div>
          )}
        </form>

        {formError && (
          <p
            role="alert"
            className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger"
          >
            {formError}
          </p>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => changeOpen(false)}>
            Annuler
          </Button>
          <Button type="submit" form="user-form" disabled={isPending}>
            {isPending
              ? "Enregistrement…"
              : isEdit
                ? "Enregistrer"
                : "Ajouter l'utilisateur"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
