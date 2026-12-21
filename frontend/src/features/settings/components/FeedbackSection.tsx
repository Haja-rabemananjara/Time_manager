import { useMutation } from "@tanstack/react-query";
import { MessageSquareTextIcon, SendIcon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

import { sendFeedback } from "@/features/feedback/api";
import {
  CATEGORY_LABELS,
  MESSAGE_MAX_LENGTH,
  type FeedbackCategory,
} from "@/features/feedback/types";

const CATEGORIES = Object.keys(CATEGORY_LABELS) as FeedbackCategory[];

/** A remark on the app, read by the admins. */
export function FeedbackSection() {
  const id = useId();
  const [category, setCategory] = useState<FeedbackCategory>("idea");
  const [message, setMessage] = useState("");
  const [thanked, setThanked] = useState(false);

  const send = useMutation({
    mutationFn: sendFeedback,
    onSuccess: () => {
      setMessage("");
      setThanked(true);
    },
    onError: (error) => toast.error(error.message),
  });

  const ready = message.trim().length > 0 && !send.isPending;

  return (
    <section
      aria-labelledby="feedback-title"
      className="rounded-xl border border-border bg-card p-6 shadow-soft"
    >
      <div className="mb-5 flex items-center gap-3">
        <span className="flex size-9 items-center justify-center rounded-lg bg-primary-soft text-primary">
          <MessageSquareTextIcon aria-hidden className="size-5" />
        </span>
        <div>
          <h2 id="feedback-title" className="text-base font-semibold">
            Feedback
          </h2>
          <p className="text-sm text-muted-foreground">
            Un problème, une idée ? Votre message est lu par les
            administrateurs.
          </p>
        </div>
      </div>

      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) send.mutate({ category, message: message.trim() });
        }}
      >
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Sujet</legend>
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map((value) => (
              <label
                key={value}
                className={cn(
                  "cursor-pointer rounded-lg border px-3 py-1.5 text-sm transition-colors has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
                  category === value
                    ? "border-primary bg-primary-soft font-medium text-primary"
                    : "border-border hover:bg-muted",
                )}
              >
                <input
                  type="radio"
                  name={`${id}-category`}
                  value={value}
                  checked={category === value}
                  onChange={() => setCategory(value)}
                  className="sr-only"
                />
                {CATEGORY_LABELS[value]}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="space-y-2">
          <Label htmlFor={`${id}-message`}>Votre message</Label>
          <Textarea
            id={`${id}-message`}
            value={message}
            maxLength={MESSAGE_MAX_LENGTH}
            rows={4}
            aria-describedby={`${id}-count`}
            onChange={(event) => {
              setMessage(event.target.value);
              setThanked(false);
            }}
          />
          <p id={`${id}-count`} className="text-xs text-muted-foreground">
            {message.length} / {MESSAGE_MAX_LENGTH} caractères
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={!ready}>
            <SendIcon aria-hidden />
            {send.isPending ? "Envoi…" : "Envoyer"}
          </Button>
          <p role="status" aria-live="polite" className="text-sm text-primary">
            {thanked && "Merci ! Votre message a bien été envoyé."}
          </p>
        </div>
      </form>
    </section>
  );
}
