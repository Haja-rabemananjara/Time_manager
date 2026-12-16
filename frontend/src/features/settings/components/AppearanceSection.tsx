import { PaletteIcon } from "lucide-react";
import { useId } from "react";
import { toast } from "sonner";

import { SegmentedControl } from "@/components/shared/SegmentedControl";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

import { useUpdateAppearance } from "../hooks";
import {
  FONT_SCALE_OPTIONS,
  THEME_OPTIONS,
  type Appearance,
  type FontScale,
  type Theme,
} from "../types";

function Row({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 py-5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      {children}
    </div>
  );
}

/** Theme, text size and motion. Each change is shown and saved at once. */
export function AppearanceSection({ appearance }: { appearance: Appearance }) {
  const update = useUpdateAppearance();
  const motionId = useId();

  const change = (changes: Partial<Appearance>) =>
    update.mutate(changes, {
      onError: () =>
        toast.error("Le réglage n'a pas pu être enregistré. Réessayez."),
    });

  return (
    <section
      aria-labelledby="appearance-title"
      className="rounded-xl border border-border bg-card p-6 shadow-soft"
    >
      <div className="mb-5 flex items-center gap-3">
        <span className="flex size-9 items-center justify-center rounded-lg bg-primary-soft text-primary">
          <PaletteIcon aria-hidden className="size-5" />
        </span>
        <div>
          <h2 id="appearance-title" className="text-base font-semibold">
            Apparence
          </h2>
          <p className="text-sm text-muted-foreground">
            Ces réglages vous suivent sur tous vos appareils.
          </p>
        </div>
      </div>

      <div className="divide-y divide-border">
        <Row
          title="Thème"
          hint="Automatique suit le réglage clair ou sombre de votre appareil."
        >
          <SegmentedControl<Theme>
            label="Thème"
            value={appearance.theme}
            options={THEME_OPTIONS}
            onChange={(theme) => change({ theme })}
          />
        </Row>

        <Row
          title="Taille du texte"
          hint="Agrandit tout le texte de l'application."
        >
          <SegmentedControl<`${FontScale}`>
            label="Taille du texte"
            value={`${appearance.font_scale}`}
            options={FONT_SCALE_OPTIONS.map((option) => ({
              value: `${option.value}`,
              label: option.label,
            }))}
            onChange={(scale) =>
              change({ font_scale: Number(scale) as FontScale })
            }
          />
        </Row>

        <Row
          title="Réduire les animations"
          hint="Coupe les mouvements et les fondus, utile si les animations vous gênent."
        >
          <div className="flex items-center gap-3">
            <Label htmlFor={motionId} className="sr-only">
              Réduire les animations
            </Label>
            <Switch
              id={motionId}
              checked={appearance.reduce_motion}
              onCheckedChange={(reduce_motion) => change({ reduce_motion })}
            />
          </div>
        </Row>
      </div>
    </section>
  );
}
