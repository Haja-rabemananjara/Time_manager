import { BellRingIcon } from "lucide-react";
import { useId } from "react";
import { toast } from "sonner";

import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { PushToggle } from "@/features/push/PushToggle";

import { useUpdateAppearance } from "../hooks";
import { DELAY_CHOICES, type Preferences, type Reminders } from "../types";

type DelayField =
  | "first_clock_in_reminder_min"
  | "second_clock_in_reminder_min"
  | "clock_out_reminder_min";

const DELAYS: {
  field: DelayField;
  label: string;
  company: keyof Reminders["reminder_defaults"];
  when: string;
}[] = [
  {
    field: "first_clock_in_reminder_min",
    label: "Premier rappel d'arrivée",
    company: "first",
    when: "avant le début",
  },
  {
    field: "second_clock_in_reminder_min",
    label: "Second rappel d'arrivée",
    company: "second",
    when: "avant le début",
  },
  {
    field: "clock_out_reminder_min",
    label: "Rappel de départ",
    company: "clock_out",
    when: "avant la fin",
  },
];

function DelaySelect({
  preferences,
  field,
  label,
  company,
  when,
  onChange,
}: (typeof DELAYS)[number] & {
  preferences: Preferences;
  onChange: (value: number | null) => void;
}) {
  const id = useId();
  const value = preferences[field];
  const fallback = preferences.reminder_defaults[company];
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <p id={`${id}-when`} className="text-xs text-muted-foreground">
        En minutes {when}
      </p>
      <select
        id={id}
        aria-describedby={`${id}-when`}
        value={value === null ? "" : String(value)}
        onChange={(event) =>
          onChange(event.target.value ? Number(event.target.value) : null)
        }
        disabled={!preferences.reminders_enabled}
        className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
      >
        <option value="">Entreprise ({fallback} min)</option>
        {DELAY_CHOICES.map((minutes) => (
          <option key={minutes} value={minutes}>
            {minutes} min
          </option>
        ))}
      </select>
    </div>
  );
}

function Toggle({
  title,
  hint,
  checked,
  onChange,
}: {
  title: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <Label htmlFor={id} className="text-sm font-medium">
          {title}
        </Label>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

/** Clock reminders (when, or not at all) and whether to also get e-mails. */
export function NotificationsSection({
  preferences,
}: {
  preferences: Preferences;
}) {
  const update = useUpdateAppearance();

  const change = (changes: Partial<Preferences>) =>
    update.mutate(changes, {
      onError: (error) => toast.error(error.message),
    });

  return (
    <section
      aria-labelledby="notifications-title"
      className="rounded-xl border border-border bg-card p-6 shadow-soft"
    >
      <div className="mb-5 flex items-center gap-3">
        <span className="flex size-9 items-center justify-center rounded-lg bg-primary-soft text-primary">
          <BellRingIcon aria-hidden className="size-5" />
        </span>
        <div>
          <h2 id="notifications-title" className="text-base font-semibold">
            Notifications
          </h2>
          <p className="text-sm text-muted-foreground">
            Ce que l'application vous rappelle, et par où.
          </p>
        </div>
      </div>

      <div className="space-y-5">
        <Toggle
          title="Rappels de pointage"
          hint="Les jours où vous avez un planning : un rappel avant le début si vous n'avez pas pointé, et un avant la fin si vous n'avez pas pointé votre départ."
          checked={preferences.reminders_enabled}
          onChange={(reminders_enabled) => change({ reminders_enabled })}
        />

        <fieldset
          className="grid gap-4 sm:grid-cols-3"
          disabled={!preferences.reminders_enabled}
        >
          <legend className="sr-only">Quand être rappelé</legend>
          {DELAYS.map((delay) => (
            <DelaySelect
              key={delay.field}
              {...delay}
              preferences={preferences}
              onChange={(value) => change({ [delay.field]: value })}
            />
          ))}
        </fieldset>
        <p className="text-xs text-muted-foreground">
          Les rappels arrivent dans l'application (la cloche) et en notification
          push sur les appareils où vous l'avez activée. Jamais par e-mail.
        </p>

        <div className="space-y-5 border-t border-border pt-5">
          <PushToggle />
          <Toggle
            title="Recevoir aussi par e-mail"
            hint="Demandes et décisions (congés, télétravail, corrections), alertes de conformité, changements de rôle. Elles restent toujours visibles dans l'application."
            checked={preferences.channel_email}
            onChange={(channel_email) => change({ channel_email })}
          />
        </div>
      </div>
    </section>
  );
}
