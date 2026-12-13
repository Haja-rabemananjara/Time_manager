import { Skeleton } from "@/components/ui/skeleton";
import { ChevronDownIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { personName } from "@/features/teams/format";

import { useActorSearch, useDebounced } from "../hooks";

type Props = {
  /** Id of the chosen actor, or "" for everyone. */
  value: string;
  /** Name shown for the chosen actor. */
  label: string;
  onChange: (id: string, label: string) => void;
};

/** Searchable actor filter: the search runs on the server, not on a full list. */
export function ActorPicker({ value, label, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const settled = useDebounced(term.trim());
  const actors = useActorSearch(settled, open);

  return (
    <div className="flex items-center gap-1">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            className="w-56 justify-between font-normal"
            aria-label={`Acteur : ${value ? label : "tous"}. Changer l'acteur.`}
          >
            <span className="truncate">
              {value ? label : "Tous les acteurs"}
            </span>
            <ChevronDownIcon aria-hidden className="opacity-60" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          aria-label="Choisir l'acteur"
          className="w-72 p-0"
          align="start"
        >
          <Command shouldFilter={false}>
            <CommandInput
              placeholder="Nom ou e-mail"
              value={term}
              onValueChange={setTerm}
            />
            <CommandList>
              <CommandEmpty>
                {actors.isLoading ? (
                  <div
                    role="status"
                    aria-busy="true"
                    className="space-y-2 px-2 py-1"
                  >
                    <span className="sr-only">Chargement en cours</span>
                    <Skeleton aria-hidden className="h-6 w-full" />
                    <Skeleton
                      aria-hidden
                      className="h-6 w-4/5"
                      style={{ animationDelay: "0.15s" }}
                    />
                    <Skeleton
                      aria-hidden
                      className="h-6 w-3/5"
                      style={{ animationDelay: "0.3s" }}
                    />
                  </div>
                ) : (
                  "Aucun compte trouvé."
                )}
              </CommandEmpty>
              <CommandGroup>
                {(actors.data ?? []).map((user) => (
                  <CommandItem
                    key={user.id}
                    value={user.id}
                    onSelect={() => {
                      onChange(user.id, personName(user));
                      setOpen(false);
                    }}
                  >
                    <span className="min-w-0">
                      <span className="block truncate">{personName(user)}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {user.email}
                      </span>
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {value && (
        <Button
          variant="ghost"
          size="icon"
          aria-label="Retirer le filtre acteur"
          onClick={() => onChange("", "")}
        >
          <XIcon aria-hidden />
        </Button>
      )}
    </div>
  );
}
