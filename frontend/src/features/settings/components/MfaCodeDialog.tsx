import { useId, useState } from "react";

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

type Props = {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  /** Also asks for the password, to turn the protection off. */
  withPassword?: boolean;
  destructive?: boolean;
  isPending: boolean;
  /** Sends the values; an error it throws is shown in the dialog. */
  onSubmit: (values: { password: string; code: string }) => Promise<void>;
  onClose: () => void;
};

/** Asks for a code of the app (and the password when needed) before acting. */
export function MfaCodeDialog({
  open,
  title,
  description,
  confirmLabel,
  withPassword = false,
  destructive = false,
  isPending,
  onSubmit,
  onClose,
}: Readonly<Props>) {
  const id = useId();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const close = () => {
    setPassword("");
    setCode("");
    setProblem(null);
    onClose();
  };

  const submit = async () => {
    if ((withPassword && !password) || !code.trim()) {
      setProblem(
        withPassword
          ? "Saisissez votre mot de passe et un code."
          : "Saisissez un code.",
      );
      return;
    }
    try {
      await onSubmit({ password, code: code.trim() });
      close();
    } catch (error) {
      setProblem((error as Error).message);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          id={`${id}-form`}
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {withPassword && (
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-password`}>Mot de passe</Label>
              <Input
                id={`${id}-password`}
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-code`}>
              Code de l'application ou de secours
            </Label>
            <Input
              id={`${id}-code`}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={20}
              className="font-mono tracking-widest"
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
          </div>
        </form>
        {problem && (
          <p
            role="alert"
            className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger"
          >
            {problem}
          </p>
        )}
        <DialogFooter>
          <Button
            type="submit"
            form={`${id}-form`}
            variant={destructive ? "destructive" : "default"}
            disabled={isPending}
          >
            {isPending ? "Un instant…" : confirmLabel}
          </Button>
          <Button variant="outline" onClick={close}>
            Annuler
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
