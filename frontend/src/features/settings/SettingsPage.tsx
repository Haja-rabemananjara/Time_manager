import { RefreshCwIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

import { AppearanceSection } from "./components/AppearanceSection";
import { DevicesSection } from "./components/DevicesSection";
import { FeedbackSection } from "./components/FeedbackSection";
import { LocationSection } from "./components/LocationSection";
import { MfaSection } from "./components/MfaSection";
import { NotificationsSection } from "./components/NotificationsSection";
import { WallpaperSection } from "./components/WallpaperSection";
import { useAppearance } from "./hooks";

/** Settings of the signed-in person. */
export function SettingsPage() {
  const appearance = useAppearance();

  return (
    <div className="mx-auto max-w-3xl">
      <header className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Paramètres</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Réglez l'application selon vos préférences.
        </p>
      </header>

      {appearance.isPending && (
        <Skeleton aria-busy="true" className="h-72 rounded-xl" />
      )}

      {appearance.isError && (
        <div className="rounded-xl border border-border bg-card p-10 text-center shadow-soft">
          <p className="font-medium">Vos réglages n'ont pas pu être chargés.</p>
          <Button
            variant="outline"
            className="mt-4"
            onClick={() => void appearance.refetch()}
          >
            <RefreshCwIcon aria-hidden />
            Réessayer
          </Button>
        </div>
      )}

      {appearance.data && (
        <div className="space-y-6">
          <AppearanceSection appearance={appearance.data} />
          <WallpaperSection appearance={appearance.data} />
          <NotificationsSection preferences={appearance.data} />
          <LocationSection />
          <MfaSection />
          <DevicesSection />
          <FeedbackSection />
        </div>
      )}
    </div>
  );
}
