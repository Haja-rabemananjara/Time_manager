import { useId, useState } from "react";
import { toast } from "sonner";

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
import { today } from "@/lib/day";

import { useRequestLeave } from "./hooks";
import { LEAVE_TYPES } from "./labels";
import type { LeaveDraft, LeaveType } from "./types";

const EMPTY: LeaveDraft = { type: "paid_leave", start_date: "", end_date: "" };

type Props = { open: boolean; onOpenChange: (open: boolean) => void };

/** Asks for a leave: nothing is recorded as an absence before the answer. */
export function LeaveRequestDialog({ open, onOpenChange }: Readonly<Props>) {
  const id = useId();
  const request = useRequestLeave();
  const [draft, setDraft] = useState(EMPTY);
  const [problem, setProblem] = useState<string | null>(null);

  const close = () => {
    setDraft(EMPTY);
    setProblem(null);
    onOpenChange(false);
  };

  const submit = () => {
    if (!draft.start_date || !draft.end_date) {
      setProblem("Indiquez le premier et le dernier jour.");
      return;
    }
    if (draft.end_date < draft.start_date) {
      setProblem("Le dernier jour doit être le même jour ou après le premier.");
      return;
    }
    setProblem(null);
    request.mutate(draft, {
      onSuccess: () => {
        toast.success("Votre demande de congé a été envoyée.");
        close();
      },
      onError: (error) => setProblem(error.message),
    });
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Demander un congé</DialogTitle>
          <DialogDescription>
            Votre manager recevra la demande. Vous serez prévenu(e) de sa
            réponse.
          </DialogDescription>
        </DialogHeader>
        <form
          id={`${id}-form`}
          noValidate
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor={`${id}-type`}>Type de congé</Label>
            <Select
              value={draft.type}
              onValueChange={(type) =>
                setDraft({ ...draft, type: type as LeaveType })
              }
            >
              <SelectTrigger id={`${id}-type`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(LEAVE_TYPES).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-start`}>Premier jour</Label>
            <Input
              id={`${id}-start`}
              type="date"
              min={today()}
              value={draft.start_date}
              onChange={(event) =>
                setDraft({ ...draft, start_date: event.target.value })
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-end`}>Dernier jour (inclus)</Label>
            <Input
              id={`${id}-end`}
              type="date"
              min={draft.start_date || today()}
              value={draft.end_date}
              onChange={(event) =>
                setDraft({ ...draft, end_date: event.target.value })
              }
            />
          </div>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            Congés payés et RTT : 4 semaines au plus par demande.
          </p>
        </form>
        {problem && (
          <p
            role="alert"
            className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger"
          >
            {problem}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            Annuler
          </Button>
          <Button
            type="submit"
            form={`${id}-form`}
            disabled={request.isPending}
          >
            {request.isPending ? "Un instant…" : "Envoyer la demande"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
