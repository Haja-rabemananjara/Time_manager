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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Props = {
  open: boolean;
  title: string;
  description: string;
  isPending: boolean;
  /** Sends the refusal; an error it throws is shown in the dialog. */
  onRefuse: (comment: string) => Promise<void>;
  onClose: () => void;
};

/** A refusal always says why: the person reads it in their notification. */
export function RefuseDialog({
  open,
  title,
  description,
  isPending,
  onRefuse,
  onClose,
}: Readonly<Props>) {
  const id = useId();
  const [comment, setComment] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const close = () => {
    setComment("");
    setProblem(null);
    onClose();
  };

  const submit = async () => {
    if (!comment.trim()) {
      setProblem("Expliquez en quelques mots pourquoi vous refusez.");
      return;
    }
    try {
      await onRefuse(comment.trim());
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
          className="space-y-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <Label htmlFor={`${id}-comment`}>Motif du refus</Label>
          <Textarea
            id={`${id}-comment`}
            rows={3}
            maxLength={500}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
          />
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
            variant="destructive"
            disabled={isPending}
          >
            {isPending ? "Un instant…" : "Refuser"}
          </Button>
          <Button variant="outline" onClick={close}>
            Annuler
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
