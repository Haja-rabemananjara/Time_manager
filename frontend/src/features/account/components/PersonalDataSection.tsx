import { DownloadIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

import { usePersonalData } from "../hooks/use-personal-data";

/** Right of access: the person gets a copy of their data without asking anyone. */
export function PersonalDataSection() {
  const { download, isPending } = usePersonalData();

  return (
    <section className="rounded-xl border border-border bg-card p-6 shadow-soft">
      <h2 className="text-base font-semibold">Mes données</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Une copie de ce que l'application garde sur vous : profil, contrats,
        pointages, planning, absences. C'est un dossier ZIP de fichiers à ouvrir
        avec Excel. Gardez-le pour vous : il contient vos motifs d'absence.
      </p>
      <Button
        variant="outline"
        className="mt-5"
        disabled={isPending}
        onClick={() => void download()}
      >
        <DownloadIcon aria-hidden />
        {isPending ? "Préparation…" : "Télécharger mes données"}
      </Button>
    </section>
  );
}
