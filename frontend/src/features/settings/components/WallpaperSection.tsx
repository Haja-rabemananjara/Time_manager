import { CheckIcon, ImageIcon } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";

import { useUpdateAppearance } from "../hooks";
import { CATALOGUE, type Appearance, type Wallpaper } from "../types";

/** Catalogue of backgrounds, each shown as a small preview of itself. */
export function WallpaperSection({ appearance }: { appearance: Appearance }) {
  const update = useUpdateAppearance();

  const choose = (wallpaper: Wallpaper) =>
    update.mutate(
      { wallpaper },
      {
        onError: () =>
          toast.error("Le fond d'écran n'a pas pu être enregistré. Réessayez."),
      },
    );

  return (
    <section
      aria-labelledby="wallpaper-title"
      className="rounded-xl border border-border bg-card p-6 shadow-soft"
    >
      <div className="mb-5 flex items-center gap-3">
        <span className="flex size-9 items-center justify-center rounded-lg bg-primary-soft text-primary">
          <ImageIcon aria-hidden className="size-5" />
        </span>
        <div>
          <h2 id="wallpaper-title" className="text-base font-semibold">
            Fond d'écran
          </h2>
          <p className="text-sm text-muted-foreground">
            Il s'affiche derrière vos pages, en version claire ou sombre selon
            le thème.
          </p>
        </div>
      </div>

      <fieldset>
        <legend className="sr-only">Fond d'écran</legend>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {CATALOGUE.map((entry) => {
            const chosen = appearance.wallpaper === entry.value;
            return (
              <label key={entry.value} className="group cursor-pointer">
                <input
                  type="radio"
                  name="wallpaper"
                  value={entry.value}
                  checked={chosen}
                  onChange={() => choose(entry.value)}
                  className="peer sr-only"
                />
                <span
                  aria-hidden
                  className={cn(
                    `wallpaper-${entry.value}`,
                    "relative block h-20 rounded-lg border border-border transition-shadow",
                    "group-hover:shadow-md peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2",
                    chosen &&
                      "ring-2 ring-primary ring-offset-2 ring-offset-card",
                  )}
                >
                  {chosen && (
                    <span className="absolute top-1.5 right-1.5 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                      <CheckIcon className="size-3.5" />
                    </span>
                  )}
                </span>
                <span
                  className={cn(
                    "mt-1.5 block text-center text-sm",
                    chosen ? "font-medium" : "text-muted-foreground",
                  )}
                >
                  {entry.label}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
    </section>
  );
}
