import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCwIcon } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

import { getCompanySettings, updateCompanySettings } from "./api";
import { type Field, SECTIONS } from "./fields";
import { changesOf, type FormErrors, toForm, validate } from "./form";
import type { CompanySettings, SettingKey } from "./types";

const settingsKey = ["company-settings"] as const;

function NumberField({
  field,
  value,
  error,
  onChange,
}: {
  field: Field;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{field.label}</Label>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={field.min}
          max={field.max}
          step={1}
          value={value}
          placeholder={field.optional ? "Sans limite" : undefined}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${hintId} ${errorId}` : hintId}
          className="w-28"
        />
        <span className="text-sm text-muted-foreground">{field.unit}</span>
      </div>
      <p id={hintId} className="text-xs text-muted-foreground">
        {field.hint}
      </p>
      {error && (
        <p id={errorId} className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

function SettingsForm({ saved }: { saved: CompanySettings }) {
  const queryClient = useQueryClient();
  const [values, setValues] = useState(() => toForm(saved));
  const [errors, setErrors] = useState<FormErrors>({});
  const save = useMutation({
    mutationFn: updateCompanySettings,
    onSuccess: (settings) => {
      queryClient.setQueryData(settingsKey, settings);
      setValues(toForm(settings));
      toast.success("Paramètres enregistrés.");
    },
    onError: (error) => toast.error(error.message),
  });
  const changes = changesOf(values, saved);
  const dirty = Object.keys(changes).length > 0;

  function change(key: SettingKey, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = validate(values);
    setErrors(found);
    if (Object.keys(found).length === 0) save.mutate(changes);
  }

  function reset() {
    setValues(toForm(saved));
    setErrors({});
  }

  return (
    <form noValidate onSubmit={submit} className="space-y-6">
      {SECTIONS.map((section) => (
        <section
          key={section.title}
          aria-label={section.title}
          className="rounded-xl border border-border bg-card p-6 shadow-soft"
        >
          <h2 className="text-base font-semibold">{section.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {section.description}
          </p>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            {section.fields.map((field) => (
              <NumberField
                key={field.key}
                field={field}
                value={values[field.key]}
                error={errors[field.key]}
                onChange={(value) => change(field.key, value)}
              />
            ))}
          </div>
        </section>
      ))}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="ghost"
          disabled={!dirty || save.isPending}
          onClick={reset}
        >
          Annuler les modifications
        </Button>
        <Button type="submit" disabled={!dirty || save.isPending}>
          {save.isPending ? "Enregistrement…" : "Enregistrer"}
        </Button>
      </div>
    </form>
  );
}

/** The rules applied to every employee, edited by an admin. */
export function CompanySettingsPage() {
  const settings = useQuery({
    queryKey: settingsKey,
    queryFn: getCompanySettings,
  });

  return (
    <div className="mx-auto max-w-3xl">
      <header className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">
          Paramètres de l'entreprise
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Les règles appliquées à tous les salariés : durée du travail,
          pointage, télétravail, rappels et conservation des données.
        </p>
      </header>

      {settings.isPending && (
        <Skeleton aria-busy="true" className="h-96 rounded-xl" />
      )}

      {settings.isError && (
        <div
          role="alert"
          className="rounded-xl border border-border bg-card p-10 text-center shadow-soft"
        >
          <p className="font-medium">
            Les paramètres n'ont pas pu être chargés.
          </p>
          <Button
            variant="outline"
            className="mt-4"
            onClick={() => void settings.refetch()}
          >
            <RefreshCwIcon aria-hidden />
            Réessayer
          </Button>
        </div>
      )}

      {settings.data && <SettingsForm saved={settings.data} />}
    </div>
  );
}
