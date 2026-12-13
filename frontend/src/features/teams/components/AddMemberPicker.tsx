import { Skeleton } from "@/components/ui/skeleton";
import { PlusIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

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

import { TeamError } from "../api";
import { personName } from "../format";
import { useAddMember, useUsers } from "../hooks";

type Props = { teamId: string; memberIds: string[] };

/** Searchable list of the active accounts that are not in the team yet. */
export function AddMemberPicker({ teamId, memberIds }: Props) {
  const [open, setOpen] = useState(false);
  const users = useUsers();
  const add = useAddMember();
  const candidates = (users.data ?? []).filter(
    (user) => user.is_active && !memberIds.includes(user.id),
  );

  const pick = (userId: string, name: string) => {
    setOpen(false);
    add.mutate(
      { teamId, userId },
      {
        onSuccess: () => toast.success(`${name} a rejoint l'équipe`),
        onError: (error) =>
          toast.error(
            error instanceof TeamError
              ? error.message
              : "L'ajout a échoué. Réessayez.",
          ),
      },
    );
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm" className="shrink-0" disabled={add.isPending}>
          <PlusIcon aria-hidden />
          Ajouter des membres
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0" align="end">
        <Command>
          <CommandInput placeholder="Nom ou e-mail" />
          <CommandList>
            <CommandEmpty>
              {users.isLoading ? (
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
                "Personne à ajouter."
              )}
            </CommandEmpty>
            <CommandGroup>
              {candidates.map((user) => (
                <CommandItem
                  key={user.id}
                  value={`${personName(user)} ${user.email}`}
                  onSelect={() => pick(user.id, personName(user))}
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
  );
}
