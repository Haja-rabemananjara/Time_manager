import { ChevronDownIcon, LogOutIcon, MenuIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { useLogout } from "@/features/auth/hooks/use-logout";
import { ROLE_LABELS, type TokenClaims } from "@/features/auth/jwt";

import { PresenceDot } from "./PresenceDot";
import { NotificationBell } from "./notifications/NotificationBell";
import { useAccountIdentity } from "./use-account-identity";
type AppTopbarProps = {
  title: string;
  user: TokenClaims;
  onOpenMenu: () => void;
};

export function AppTopbar({ title, user, onOpenMenu }: AppTopbarProps) {
  const { logout, isPending } = useLogout();
  const identity = useAccountIdentity(user);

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
        <NotificationBell />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex items-center gap-2 rounded-lg py-1 pr-2 pl-1 transition-colors duration-150 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              aria-label="Menu du compte"
            >
              <span
                aria-hidden
                className="relative flex size-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground"
              >
                {identity.initials}
                <PresenceDot userId={user.user_id} />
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
                {identity.name}
              </p>
              {identity.name !== user.email && (
                <p className="truncate text-xs text-muted-foreground">
                  {user.email}
                </p>
              )}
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
