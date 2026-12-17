import { CheckIcon, ImageIcon, Trash2Icon, UploadIcon } from "lucide-react";
import { useRef, useState, type CSSProperties } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import {
  useDeleteWallpaper,
  useUpdateAppearance,
  useUploadWallpaper,
} from "../hooks";
import { CATALOGUE, type Appearance, type Wallpaper } from "../types";
import { useWallpaperImage } from "../use-wallpaper";
import { RULES, RULES_TEXT, checkWallpaperFile } from "../wallpaper-rules";

function Choice({
  value,
  label,
  chosen,
  onChoose,
  className,
  style,
}: {
  value: Wallpaper;
  label: string;
  chosen: boolean;
  onChoose: () => void;
  className: string;
  style?: CSSProperties;
}) {
  return (
    <label className="group cursor-pointer">
      <input
        type="radio"
        name="wallpaper"
        value={value}
        checked={chosen}
        onChange={onChoose}
        className="peer sr-only"
      />
      <span
        aria-hidden
        style={style}
        className={cn(
          className,
          "relative block h-20 rounded-lg border border-border bg-cover bg-center transition-shadow",
          "group-hover:shadow-md peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2",
          chosen && "ring-2 ring-primary ring-offset-2 ring-offset-card",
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
        {label}
      </span>
    </label>
  );
}

/** Catalogue of backgrounds, plus the person's own imported image. */
export function WallpaperSection({ appearance }: { appearance: Appearance }) {
  const update = useUpdateAppearance();
  const upload = useUploadWallpaper();
  const remove = useDeleteWallpaper();
  const input = useRef<HTMLInputElement>(null);
  const [confirming, setConfirming] = useState(false);
  const image = useWallpaperImage(appearance.has_wallpaper_image);
  const busy = upload.isPending || remove.isPending;

  const choose = (wallpaper: Wallpaper) =>
    update.mutate(
      { wallpaper },
      {
        onError: () =>
          toast.error("Le fond d'écran n'a pas pu être enregistré. Réessayez."),
      },
    );

  async function send(file: File | undefined) {
    if (input.current) input.current.value = "";
    if (!file) return;
    const refused = await checkWallpaperFile(file);
    if (refused) {
      toast.error(refused);
      return;
    }
    upload.mutate(file, {
      onSuccess: () => toast.success("Votre image est maintenant votre fond."),
      onError: (error) => toast.error(error.message),
    });
  }

  const erase = () =>
    remove.mutate(undefined, {
      onSuccess: () => {
        setConfirming(false);
        toast.success("Votre image a été supprimée.");
      },
      onError: () =>
        toast.error("L'image n'a pas pu être supprimée. Réessayez."),
    });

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
          {CATALOGUE.map((entry) => (
            <Choice
              key={entry.value}
              value={entry.value}
              label={entry.label}
              chosen={appearance.wallpaper === entry.value}
              onChoose={() => choose(entry.value)}
              className={`wallpaper-${entry.value}`}
            />
          ))}
          {appearance.has_wallpaper_image && (
            <Choice
              value="custom"
              label="Mon image"
              chosen={appearance.wallpaper === "custom"}
              onChoose={() => choose("custom")}
              className="bg-muted"
              style={
                image.data
                  ? { backgroundImage: `url("${image.data}")` }
                  : undefined
              }
            />
          )}
        </div>
      </fieldset>

      <div className="mt-5 flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">
          Votre propre image : {RULES_TEXT} Elle n'est visible que par vous.
        </p>
        <div className="flex shrink-0 gap-2">
          <input
            ref={input}
            type="file"
            accept={RULES.types.join(",")}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(event) => void send(event.target.files?.[0])}
            data-testid="wallpaper-file"
          />
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => input.current?.click()}
          >
            <UploadIcon aria-hidden />
            {upload.isPending ? "Envoi…" : "Importer une image"}
          </Button>
          {appearance.has_wallpaper_image && (
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => setConfirming(true)}
            >
              <Trash2Icon aria-hidden />
              Supprimer mon image
            </Button>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Supprimer votre image ?"
        description="Elle sera effacée du serveur et votre fond redeviendra uni. Pour la retrouver, il faudra l'importer à nouveau."
        confirmLabel="Supprimer"
        destructive
        isPending={remove.isPending}
        onConfirm={erase}
      />
    </section>
  );
}
