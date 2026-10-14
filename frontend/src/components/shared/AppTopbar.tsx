import { BellIcon, ChevronDownIcon, LogOutIcon, MenuIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useLogout } from "@/features/auth/hooks/use-logout";
import { ROLE_LABELS, type TokenClaims } from "@/features/auth/jwt";

import { initialsFromEmail } from "./nav-config";

type AppTopbarProps = {
  title: string;
  user: TokenClaims;
  onOpenMenu: () => void;
};

export function AppTopbar({ title, user, onOpenMenu }: AppTopbarProps) {
  const { logout, isPending } = useLogout();

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-surface-alt/95 px-4 backdrop-blur sm:px-7">
      <Button
        variant="outline"
        size="icon"
        className="lg:hidden"
        onClick={onOpenMenu}
        aria-label="Ouvrir le menu"
      >
        <MenuIcon aria-hidden />
      </Button>

      <p className="truncate text-lg font-semibold tracking-tight">{title}</p>

      <div className="ml-auto flex items-center gap-2">
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="icon" aria-label="Notifications">
              <BellIcon aria-hidden />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-72 text-center">
            <BellIcon
              className="mx-auto size-5 text-muted-foreground"
              aria-hidden
            />
            <p className="mt-2 text-sm font-medium">Aucune notification</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Vos alertes de pointage et de planning apparaîtront ici.
            </p>
          </PopoverContent>
        </Popover>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex items-center gap-2 rounded-lg py-1 pr-2 pl-1 transition-colors duration-150 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              aria-label="Menu du compte"
            >
              <span
                aria-hidden
                className="flex size-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground"
              >
                {initialsFromEmail(user.email)}
              </span>
              <ChevronDownIcon
                className="size-4 text-muted-foreground"
                aria-hidden
              />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuLabel className="font-normal">
              <p className="truncate text-sm font-medium text-foreground">
                {user.email}
              </p>
              <p className="text-xs text-muted-foreground">
                {ROLE_LABELS[user.role]}
              </p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={logout} disabled={isPending}>
              <LogOutIcon aria-hidden />
              {isPending ? "Déconnexion…" : "Se déconnecter"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
