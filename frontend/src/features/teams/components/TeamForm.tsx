import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

import { personName } from "../format";
import { teamSchema, type TeamFormValues } from "../schema";
import type { TeamPerson } from "../types";

type Props = {
  /** People who may lead a team: active managers and admins. */
  managers: TeamPerson[];
  /** Only admins choose or change the manager; others see it read-only. */
  canChooseManager: boolean;
  managerName?: string;
  defaultValues?: TeamFormValues;
  submitting?: boolean;
  onSubmit: (values: TeamFormValues) => void;
  onCancel: () => void;
};

/** Name, description and manager of a team. */
export function TeamForm({
  managers,
  canChooseManager,
  managerName,
  defaultValues,
  submitting,
  onSubmit,
  onCancel,
}: Props) {
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<TeamFormValues>({
    resolver: zodResolver(teamSchema),
    defaultValues: defaultValues ?? {
      name: "",
      description: "",
      manager_id: "",
    },
  });

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="team-name">Nom de l'équipe *</Label>
        <Input
          id="team-name"
          aria-invalid={!!errors.name}
          aria-describedby={errors.name ? "team-name-error" : undefined}
          {...register("name")}
        />
        {errors.name && (
          <p
            id="team-name-error"
            role="alert"
            className="text-sm text-destructive"
          >
            {errors.name.message}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="team-description">Description</Label>
        <Textarea
          id="team-description"
          rows={3}
          aria-invalid={!!errors.description}
          {...register("description")}
        />
        {errors.description && (
          <p role="alert" className="text-sm text-destructive">
            {errors.description.message}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="team-manager">Manager *</Label>
        {canChooseManager ? (
          <Controller
            control={control}
            name="manager_id"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger
                  id="team-manager"
                  className="w-full"
                  aria-invalid={!!errors.manager_id}
                >
                  <SelectValue placeholder="Choisir un manager" />
                </SelectTrigger>
                <SelectContent>
                  {managers.map((manager) => (
                    <SelectItem key={manager.id} value={manager.id}>
                      {personName(manager)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        ) : (
          <p id="team-manager" className="text-sm">
            {managerName ?? "Non renseigné"}
            <span className="block text-xs text-muted-foreground">
              Seul un administrateur peut changer le manager.
            </span>
          </p>
        )}
        {errors.manager_id && (
          <p role="alert" className="text-sm text-destructive">
            {errors.manager_id.message}
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={submitting}>
          {submitting ? "Enregistrement…" : "Enregistrer"}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          Annuler
        </Button>
      </div>
    </form>
  );
}
