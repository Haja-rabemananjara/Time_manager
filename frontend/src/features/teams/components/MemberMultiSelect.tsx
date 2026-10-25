import { useState } from "react";
import { Check, ChevronsUpDown, ShieldCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { cn } from "@/lib/utils";
import type { User } from "../schema";

type Props = {
  id?: string;
  options: User[];
  value: string[];
  onChange: (ids: string[]) => void;
  lockedId?: string; // le manager : toujours membre, non retirable
  disabled?: boolean;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
};

const fullName = (u: User) => `${u.firstName} ${u.lastName}`;

export function MemberMultiSelect({
  id,
  options,
  value,
  onChange,
  lockedId,
  disabled,
  ...aria
}: Props) {
  const [open, setOpen] = useState(false);
  const selected = options.filter((u) => value.includes(u.id));

  const toggle = (userId: string) => {
    if (userId === lockedId) return;
    onChange(
      value.includes(userId)
        ? value.filter((v) => v !== userId)
        : [...value, userId],
    );
  };

  return (
    <div className="space-y-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            disabled={disabled}
            {...aria}
            className="w-full justify-between font-normal"
          >
            {selected.length
              ? `${selected.length} membre(s) sélectionné(s)`
              : "Ajouter des membres…"}
            <ChevronsUpDown
              className="ml-2 h-4 w-4 shrink-0 opacity-50"
              aria-hidden="true"
            />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          className="w-[--radix-popover-trigger-width] p-0"
          align="start"
        >
          <Command>
            <CommandInput placeholder="Rechercher un employé…" />
            <CommandList>
              <CommandEmpty>Aucun employé trouvé.</CommandEmpty>
              <CommandGroup>
                {options.map((u) => {
                  const isSelected = value.includes(u.id);
                  return (
                    <CommandItem
                      key={u.id}
                      value={`${fullName(u)} ${u.email}`}
                      onSelect={() => toggle(u.id)}
                      disabled={u.id === lockedId}
                    >
                      <Check
                        className={cn(
                          "mr-2 h-4 w-4",
                          isSelected ? "opacity-100" : "opacity-0",
                        )}
                        aria-hidden="true"
                      />
                      <span>{fullName(u)}</span>
                      <span className="ml-2 text-xs text-muted-foreground">
                        {u.email}
                      </span>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      <ul className="flex flex-wrap gap-2" aria-label="Membres sélectionnés">
        {selected.map((u) => (
          <li key={u.id}>
            {u.id === lockedId ? (
              <Badge>
                <ShieldCheck className="mr-1 h-3 w-3" aria-hidden="true" />
                {fullName(u)} · Manager
              </Badge>
            ) : (
              <Badge variant="secondary" className="gap-1">
                {fullName(u)}
                <button
                  type="button"
                  onClick={() => toggle(u.id)}
                  aria-label={`Retirer ${fullName(u)} de l'équipe`}
                  className="rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </Badge>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
