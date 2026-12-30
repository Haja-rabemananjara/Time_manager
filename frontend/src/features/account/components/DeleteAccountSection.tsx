import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { Notice } from "@/components/shared/Notice";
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
import { clearTokens } from "@/features/auth/token-storage";
import { failure } from "@/features/corrections/api";
import { apiFetch } from "@/lib/api-client";

type DeleteAccountSectionProps = { email: string };

/**
 * Account deletion with a double confirmation: open the dialog, then type
 * the account e-mail (issue #45). The API deactivates the account at once;
 * the name stays with the hours for the legal period (docs/RGPD.md).
 */
export function DeleteAccountSection({ email }: DeleteAccountSectionProps) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [pending, setPending] = useState(false);
  const matches = typed.trim().toLowerCase() === email.toLowerCase();

  function changeOpen(next: boolean) {
    setOpen(next);
    if (!next) setTyped("");
  }

  async function deleteAccount() {
    setPending(true);
    try {
      const response = await apiFetch("/v1/users/me/", { method: "DELETE" });
      if (response.status === 400) {
        // Refused on purpose, for the last administrator or the manager of a
        // team: the server says why. the server says why.
        toast.error((await failure(response)).message);
        setPending(false);
        return;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      clearTokens();
      toast.success("Votre compte a été supprimé.");
      navigate("/connexion", { replace: true });
    } catch {
      toast.error("La suppression n'a pas abouti. Réessayez.");
      setPending(false);
    }
  }

  return (
    <section className="rounded-xl border border-danger/30 bg-card p-6 shadow-soft">
      <h2 className="text-base font-semibold">Supprimer mon compte</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Votre accès est coupé immédiatement. Votre nom et vos heures sont gardés
        5 ans au maximum, pour répondre aux obligations légales de l'employeur,
        puis votre compte est anonymisé.
      </p>
      <Button
        variant="outline"
        className="mt-5 border-danger/40 text-danger hover:bg-danger-soft hover:text-danger"
        onClick={() => changeOpen(true)}
      >
        Supprimer mon compte
      </Button>

      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogContent className="sm:max-w-md" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Supprimer votre compte ?</DialogTitle>
            <DialogDescription>
              Pour confirmer, saisissez votre adresse e-mail.
            </DialogDescription>
          </DialogHeader>
          <Notice tone="danger" title="Cette action est définitive">
            Votre accès est coupé tout de suite, votre téléphone et votre photo
            sont effacés. Vous ne pourrez pas annuler vous-même. Votre nom et
            vos heures restent 5 ans au maximum, puis sont anonymisés.
          </Notice>
          <div className="space-y-2">
            <Label htmlFor="delete-confirm-email">{email}</Label>
            <Input
              id="delete-confirm-email"
              type="email"
              autoComplete="off"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          </div>
          <DialogFooter className="flex-row justify-between sm:justify-between">
            <Button
              className="bg-danger text-primary-foreground hover:bg-danger/90"
              disabled={!matches || pending}
              onClick={deleteAccount}
            >
              {pending ? "Un instant…" : "Supprimer définitivement"}
            </Button>
            <Button variant="outline" onClick={() => changeOpen(false)}>
              Annuler
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
