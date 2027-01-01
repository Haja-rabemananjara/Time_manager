import { useState } from "react";
import { toast } from "sonner";

import { apiFetch } from "@/lib/api-client";
import { today } from "@/lib/day";
import { saveFile } from "@/lib/save-file";

/**
 * Downloads everything the application keeps about a person (GDPR): one's own
 * data, or those of `userId` for an admin. The server writes the audit line.
 */
export function usePersonalData() {
  const [isPending, setIsPending] = useState(false);

  async function download(userId = "me") {
    setIsPending(true);
    try {
      const response = await apiFetch(`/v1/users/${userId}/personal-data/`);
      await saveFile(response, `donnees-personnelles-${today()}.zip`);
      toast.success("Le fichier est téléchargé.");
    } catch {
      toast.error("Les données n'ont pas pu être exportées. Réessayez.");
    } finally {
      setIsPending(false);
    }
  }

  return { download, isPending };
}
