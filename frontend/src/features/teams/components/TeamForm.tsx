import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MemberMultiSelect } from "./MemberMultiSelect";
import { teamSchema, type TeamFormValues, type User } from "../schema";

type Props = {
  users: User[];
  defaultValues?: Partial<TeamFormValues>;
  submitting?: boolean;
  onSubmit: (v: TeamFormValues) => void;
  onCancel: () => void;
};

export function TeamForm({
  users,
  defaultValues,
  submitting,
  onSubmit,
  onCancel,
}: Props) {
  const {
    register,
    control,
    handleSubmit,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<TeamFormValues>({
    resolver: zodResolver(teamSchema),
    defaultValues: {
      name: "",
      description: "",
      managerId: "",
      memberIds: [],
      ...defaultValues,
    },
  });

  const managers = users.filter((u) => u.role === "manager");

  // Le manager est toujours membre de son équipe.
  const handleManagerChange = (id: string) => {
    setValue("managerId", id, { shouldValidate: true });
    const members = getValues("memberIds");
    if (!members.includes(id)) setValue("memberIds", [...members, id]);
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="max-w-xl space-y-6"
    >
      <div className="space-y-2">
        <Label htmlFor="name">Nom de l'équipe *</Label>
        <Input
          id="name"
          aria-invalid={!!errors.name}
          aria-describedby={errors.name ? "name-err" : undefined}
          {...register("name")}
        />
        {errors.name && (
          <p id="name-err" role="alert" className="text-sm text-destructive">
            {errors.name.message}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="description">Description</Label>
        <Textarea id="description" rows={3} {...register("description")} />
        {errors.description && (
          <p role="alert" className="text-sm text-destructive">
            {errors.description.message}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="manager">Manager *</Label>
        <Controller
          control={control}
          name="managerId"
          render={({ field }) => (
            <Select value={field.value} onValueChange={handleManagerChange}>
              <SelectTrigger id="manager" aria-invalid={!!errors.managerId}>
                <SelectValue placeholder="Choisir un manager" />
              </SelectTrigger>
              <SelectContent>
                {managers.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.firstName} {m.lastName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
        {errors.managerId && (
          <p role="alert" className="text-sm text-destructive">
            {errors.managerId.message}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="members">Membres</Label>
        <Controller
          control={control}
          name="memberIds"
          render={({ field }) => (
            <MemberMultiSelect
              id="members"
              options={users}
              value={field.value}
              onChange={field.onChange}
              lockedId={getValues("managerId") || undefined}
            />
          )}
        />
      </div>

      <div className="flex gap-3">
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
