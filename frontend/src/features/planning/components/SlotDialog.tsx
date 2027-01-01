import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarDaysIcon, Trash2Icon } from "lucide-react";
import { useEffect, useState } from "react";
import { fr } from "react-day-picker/locale";
import { Controller, useForm, useWatch } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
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
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { formatDay, fromPickerDate, toPickerDate } from "@/lib/day";

import { SlotError } from "../api";
import { slotFormSchema, type SlotFormValues } from "../schemas";
import {
  MODE_LABELS,
  TYPE_LABELS,
  personName,
  type PlannedUser,
  type Schedule,
  type ScheduleType,
  type WorkMode,
} from "../types";
import { canBeRemote, shortTime } from "../week";

/** What the dialog is opened for: a new slot on a day, or an existing slot. */
export type SlotTarget =
  /** person is null when the slot is created from the "Nouveau créneau" button. */
  | { kind: "create"; person: PlannedUser | null; date: string }
  | { kind: "edit"; slot: Schedule }
  /** The viewer asks for a remote day: only the date and the hours are free. */
  | { kind: "remote"; date: string };

type SlotDialogProps = {
  target: SlotTarget | null;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: SlotFormValues, personId?: string) => Promise<void>;
  /** People to choose from when the target has no person yet. */
  people?: PlannedUser[];
  onDelete: (slot: Schedule) => void;
  isPending: boolean;
};

const longDate = (iso: string) =>
  formatDay(iso, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

function defaultsFor(target: SlotTarget | null): SlotFormValues {
  if (target?.kind === "edit") {
    const { slot } = target;
    return {
      date: slot.date,
      planned_start: shortTime(slot.planned_start),
      planned_end: shortTime(slot.planned_end),
      type: slot.type,
      work_mode: slot.work_mode,
    };
  }
  return {
    date: target?.date ?? "",
    planned_start: "09:00",
    planned_end: "17:00",
    type: "work",
    work_mode: target?.kind === "remote" ? "remote" : "office",
  };
}

/** Create, edit or delete one planned slot, or ask for a remote day. */
export function SlotDialog({
  target,
  onOpenChange,
  onSubmit,
  onDelete,
  isPending,
  people = [],
}: SlotDialogProps) {
  const [formError, setFormError] = useState<string | null>(null);
  const [pickedId, setPickedId] = useState("");
  const [dateOpen, setDateOpen] = useState(false);
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<SlotFormValues>({
    resolver: zodResolver(slotFormSchema),
    defaultValues: defaultsFor(target),
  });

  useEffect(() => {
    if (target) reset(defaultsFor(target));
  }, [target, reset]);

  const person =
    target?.kind === "edit"
      ? target.slot.user
      : target?.kind === "create"
        ? target.person
        : null;
  const isEdit = target?.kind === "edit";
  const isRemote = target?.kind === "remote";
  const type = useWatch({ control, name: "type" });

  const mustPick = target?.kind === "create" && !target.person;

  function close() {
    setFormError(null);
    setPickedId("");
    onOpenChange(false);
  }

  async function submit(values: SlotFormValues) {
    setFormError(null);
    if (mustPick && !pickedId) {
      setFormError("Choisissez la personne à planifier.");
      return;
    }
    try {
      await onSubmit(values, mustPick ? pickedId : undefined);
      close();
    } catch (error) {
      setFormError(
        error instanceof SlotError
          ? error.message
          : "Le serveur n'a pas pu enregistrer. Réessayez.",
      );
    }
  }

  const errorText = (name: keyof SlotFormValues) =>
    errors[name] && (
      <p id={`slot-${name}-error`} className="text-xs text-danger">
        {errors[name]?.message}
      </p>
    );

  return (
    <Dialog open={Boolean(target)} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {isEdit
              ? "Modifier le créneau"
              : isRemote
                ? "Demander le télétravail"
                : "Ajouter un créneau"}
          </DialogTitle>
          <DialogDescription>
            {isRemote
              ? "Votre manager recevra la demande et pourra l'accepter ou la refuser."
              : person
                ? `Planning de ${personName(person)}.`
                : ""}
          </DialogDescription>
        </DialogHeader>

        <form
          id="slot-form"
          onSubmit={handleSubmit(submit)}
          noValidate
          className="grid grid-cols-2 gap-4"
        >
          {mustPick && (
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="slot-person">Personne</Label>
              <Select value={pickedId} onValueChange={setPickedId}>
                <SelectTrigger id="slot-person" className="w-full">
                  <SelectValue placeholder="Choisir une personne" />
                </SelectTrigger>
                <SelectContent>
                  {people.map((entry) => (
                    <SelectItem key={entry.id} value={entry.id}>
                      {personName(entry)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="col-span-2 space-y-1.5">
            <Label id="slot-date-label" htmlFor="slot-date">
              Date
            </Label>
            <Controller
              control={control}
              name="date"
              render={({ field }) => (
                <Popover open={dateOpen} onOpenChange={setDateOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      id="slot-date"
                      type="button"
                      variant="outline"
                      className="w-full justify-start font-normal first-letter:uppercase"
                      aria-labelledby="slot-date-label slot-date"
                      aria-invalid={Boolean(errors.date)}
                      aria-describedby={
                        errors.date ? "slot-date-error" : undefined
                      }
                    >
                      <CalendarDaysIcon aria-hidden />
                      {field.value ? longDate(field.value) : "Choisir une date"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      locale={fr}
                      autoFocus
                      disabled={(date) =>
                        isRemote && !canBeRemote(fromPickerDate(date))
                      }
                      selected={
                        field.value ? toPickerDate(field.value) : undefined
                      }
                      onSelect={(picked) => {
                        field.onChange(picked ? fromPickerDate(picked) : "");
                        setDateOpen(false);
                      }}
                    />
                  </PopoverContent>
                </Popover>
              )}
            />
            {errorText("date")}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="slot-start">Début</Label>
            <Input
              id="slot-start"
              type="text"
              inputMode="numeric"
              placeholder="09:00"
              maxLength={5}
              autoComplete="off"
              aria-invalid={Boolean(errors.planned_start)}
              aria-describedby={
                errors.planned_start ? "slot-planned_start-error" : undefined
              }
              {...register("planned_start")}
            />
            {errorText("planned_start")}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="slot-end">Fin</Label>
            <Input
              id="slot-end"
              type="text"
              inputMode="numeric"
              placeholder="09:00"
              maxLength={5}
              autoComplete="off"
              aria-invalid={Boolean(errors.planned_end)}
              aria-describedby={
                errors.planned_end ? "slot-planned_end-error" : undefined
              }
              {...register("planned_end")}
            />
            {errorText("planned_end")}
          </div>

          {!isRemote && (
            <div className="space-y-1.5">
              <Label htmlFor="slot-type">Type</Label>
              <Controller
                control={control}
                name="type"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={(value) =>
                      field.onChange(value as ScheduleType)
                    }
                  >
                    <SelectTrigger id="slot-type" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(TYPE_LABELS) as ScheduleType[]).map(
                        (value) => (
                          <SelectItem key={value} value={value}>
                            {TYPE_LABELS[value]}
                          </SelectItem>
                        ),
                      )}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          )}

          {type === "work" && !isRemote && (
            <div className="space-y-1.5">
              <Label htmlFor="slot-mode">Lieu</Label>
              <Controller
                control={control}
                name="work_mode"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={(value) => field.onChange(value as WorkMode)}
                  >
                    <SelectTrigger id="slot-mode" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(MODE_LABELS) as WorkMode[]).map((value) => (
                        <SelectItem key={value} value={value}>
                          {MODE_LABELS[value]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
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

        <DialogFooter className="gap-2 sm:justify-between">
          {target?.kind === "edit" ? (
            <Button
              variant="ghost"
              className="text-danger hover:bg-danger-soft hover:text-danger sm:mr-auto"
              onClick={() => onDelete(target.slot)}
              disabled={isPending}
            >
              <Trash2Icon aria-hidden />
              Supprimer le créneau
            </Button>
          ) : (
            <span className="hidden sm:block" />
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" onClick={close}>
              Annuler
            </Button>
            <Button type="submit" form="slot-form" disabled={isPending}>
              {isPending
                ? "Un instant…"
                : isEdit
                  ? "Enregistrer"
                  : isRemote
                    ? "Envoyer la demande"
                    : "Ajouter"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
