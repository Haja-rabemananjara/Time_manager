import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TeamError } from "@/features/teams/api";

import { useHandOver } from "../hooks/use-hand-over";
import { ApiError, useUserActions } from "../hooks/use-user-actions";
import { fullName, type User } from "../types";

type Props = { user: User; onClose: () => void; onDone: () => void };

/** Closes an account. The teams the person leads get another manager first. */
export function DeactivateUserDialog({
  user,
  onClose,
  onDone,
}: Readonly<Props>) {
  const { led, managers, isLoading, handOver } = useHandOver(user);
  const { deactivateUser } = useUserActions();
  const [managerId, setManagerId] = useState("");
  const [missing, setMissing] = useState(false);
  const [pending, setPending] = useState(false);
  const teams = led.map((team) => team.name).join(", ");

  async function confirm() {
    if (led.length > 0 && !managerId) {
      setMissing(true);
      return;
    }
    setPending(true);
    try {
      await handOver(managerId);
      await deactivateUser(user.id);
      toast.success(`${fullName(user)} a été désactivé.`);
      onDone();
    } catch (error) {
      toast.error(
        error instanceof ApiError || error instanceof TeamError
          ? error.message
          : "L'action n'a pas abouti. Réessayez.",
      );
    } finally {
      onClose();
    }
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={onClose}
      title={`Désactiver ${fullName(user)} ?`}
      description="Cette personne ne pourra plus se connecter. Ses pointages sont conservés et vous pourrez réactiver le compte à tout moment."
      confirmLabel="Désactiver"
      destructive
      onConfirm={confirm}
      isPending={pending || isLoading}
    >
      {led.length > 0 && (
        <div className="space-y-1.5">
          <Label htmlFor="next-manager">Nouveau manager pour : {teams}</Label>
          <Select value={managerId} onValueChange={setManagerId}>
            <SelectTrigger
              id="next-manager"
              className="w-full"
              aria-invalid={missing && !managerId}
              aria-describedby="next-manager-hint"
            >
              <SelectValue placeholder="Choisir un manager" />
            </SelectTrigger>
            <SelectContent>
              {managers.map((manager) => (
                <SelectItem key={manager.id} value={manager.id}>
                  {fullName(manager)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {missing && !managerId ? (
            <p
              id="next-manager-hint"
              role="alert"
              className="text-xs text-danger"
            >
              Choisissez qui reprend l'équipe.
            </p>
          ) : (
            <p id="next-manager-hint" className="text-xs text-muted-foreground">
              {user.first_name} dirige encore une équipe. Elle doit garder un
              manager.
            </p>
          )}
        </div>
      )}
    </ConfirmDialog>
  );
}
