import { useMutation, useQuery } from "@tanstack/react-query";
import { RefreshCwIcon, SendIcon, ShieldCheckIcon } from "lucide-react";
import { useState, type FormEvent, type KeyboardEvent } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { getCurrentUser } from "@/features/auth/token-storage";
import { useReportTeams } from "@/features/reports/hooks/use-report-teams";
import { formatDay } from "@/features/reports/period";
import { cn } from "@/lib/utils";
import { teamLabel } from "@/lib/team-label";

import {
  askAssistant,
  getAssistantStatus,
  type Message,
  type Source,
} from "./api";

const SUGGESTIONS = [
  "Fais le point sur l'équipe ce mois-ci.",
  "Qui dépasse ses heures de contrat ce mois-ci ?",
  "Comment évolue la ponctualité depuis trois mois ?",
  "Que dois-je regarder en priorité cette semaine ?",
];

function Sources({ sources }: { sources: Source[] }) {
  return (
    <ul
      aria-label="Données lues"
      className="mt-3 space-y-0.5 border-t border-border pt-2 text-xs text-muted-foreground"
    >
      {sources.map(({ label, date_from, date_to }) => (
        <li key={`${label}-${date_from}-${date_to}`}>
          {label} · du {formatDay(date_from)} au {formatDay(date_to)}
        </li>
      ))}
    </ul>
  );
}

function Bubble({ message }: { message: Message }) {
  const mine = message.role === "user";
  return (
    <div
      className={cn(
        "w-fit max-w-[85%] rounded-xl px-4 py-3 text-sm",
        mine
          ? "ml-auto bg-ink text-background"
          : "border border-border bg-card shadow-soft",
      )}
    >
      <span className="sr-only">{mine ? "Vous : " : "Assistant : "}</span>
      <p className="whitespace-pre-wrap break-words">{message.content}</p>
      {message.sources && message.sources.length > 0 && (
        <Sources sources={message.sources} />
      )}
    </div>
  );
}

/** Questions and answers about one team; nothing is kept when the page closes. */
function Conversation({ team }: { team: string }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const question = useMutation({
    mutationFn: (conversation: Message[]) => askAssistant(team, conversation),
    onSuccess: ({ answer, sources }, conversation) =>
      setMessages([
        ...conversation,
        { role: "assistant", content: answer, sources },
      ]),
  });

  function send(text: string) {
    const content = text.trim();
    // After a failure, "Réessayer" sends the pending question again.
    if (!content || question.isPending || question.isError) return;
    const conversation: Message[] = [...messages, { role: "user", content }];
    setMessages(conversation);
    setDraft("");
    question.mutate(conversation);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    send(draft);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      send(draft);
    }
  }

  return (
    <>
      <div
        role="log"
        aria-label="Conversation"
        aria-busy={question.isPending}
        className={cn("space-y-4", messages.length > 0 && "min-h-64")}
      >
        {messages.map((message, index) => (
          <Bubble key={index} message={message} />
        ))}
        {question.isPending && (
          <p className="animate-pulse text-sm text-muted-foreground">
            L'assistant lit les données de l'équipe…
          </p>
        )}
      </div>

      {messages.length === 0 && (
        <div
          role="group"
          aria-label="Exemples de questions"
          className="mb-4 flex flex-wrap gap-2"
        >
          {SUGGESTIONS.map((text) => (
            <Button
              key={text}
              type="button"
              variant="outline"
              className="h-auto whitespace-normal py-2 text-left"
              onClick={() => send(text)}
            >
              {text}
            </Button>
          ))}
        </div>
      )}

      {question.isError && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-4 text-sm"
        >
          <p>{question.error.message}</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => question.mutate(messages)}
          >
            <RefreshCwIcon aria-hidden />
            Réessayer
          </Button>
        </div>
      )}

      <form
        onSubmit={onSubmit}
        className="sticky bottom-4 mt-4 flex items-end gap-2 rounded-xl border border-border bg-card p-3 shadow-soft"
      >
        <Label htmlFor="assistant-question" className="sr-only">
          Votre question
        </Label>
        <Textarea
          id="assistant-question"
          value={draft}
          maxLength={1000}
          rows={2}
          placeholder="Posez une question sur les heures de l'équipe"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          className="resize-none"
        />
        <Button
          type="submit"
          size="icon"
          aria-label="Envoyer"
          disabled={!draft.trim() || question.isPending || question.isError}
        >
          <SendIcon aria-hidden />
        </Button>
      </form>
    </>
  );
}

function Notice({ children }: { children: string }) {
  return (
    <p className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground shadow-soft">
      {children}
    </p>
  );
}

/** Assistant of managers and admins: it reads the figures of one team. */
export function AssistantPage() {
  const teams = useReportTeams(getCurrentUser());
  const status = useQuery({
    queryKey: ["assistant", "status"],
    queryFn: getAssistantStatus,
  });
  const [chosenTeam, setTeam] = useState<string | null>(null);
  const team = chosenTeam ?? teams?.[0]?.id;

  function body() {
    if (status.isError) {
      return (
        <div role="alert" className="py-8 text-center">
          <p className="text-sm">L'assistant n'a pas pu être chargé.</p>
          <Button
            variant="outline"
            className="mt-3"
            onClick={() => status.refetch()}
          >
            <RefreshCwIcon aria-hidden />
            Réessayer
          </Button>
        </div>
      );
    }
    if (status.isPending || teams === null) {
      return <Skeleton aria-busy="true" className="h-64 w-full rounded-xl" />;
    }
    if (!status.data.enabled) {
      return (
        <Notice>
          L'assistant n'est pas encore activé. Un administrateur doit ajouter la
          clé d'API sur le serveur.
        </Notice>
      );
    }
    if (!team) return <Notice>Vous ne gérez aucune équipe.</Notice>;
    return (
      <>
        <div className="mb-6 w-full sm:w-60">
          <Label htmlFor="assistant-team" className="sr-only">
            Équipe
          </Label>
          <Select value={team} onValueChange={setTeam}>
            <SelectTrigger id="assistant-team" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {teams.map(({ id, name }) => (
                <SelectItem key={id} value={id}>
                  {teamLabel(name)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {/* A new team starts a new conversation. */}
        <Conversation key={team} team={team} />
      </>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <header className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Assistant IA</h1>
        <p className="mt-1 flex items-start gap-2 text-sm text-muted-foreground">
          <ShieldCheckIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          Il lit les chiffres des rapports et ne modifie rien. Les noms de
          l'équipe sont masqués avant l'envoi au service d'IA. Vérifiez une
          réponse avant de décider.
        </p>
      </header>
      {body()}
    </div>
  );
}
