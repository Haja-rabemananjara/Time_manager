import { NavLink } from "react-router-dom";

import { preloadPage } from "@/lib/pages";

import primebankLogo from "@/assets/primebank-logo-black.png";
import primebankLogoWhite from "@/assets/primebank-logo-white.png";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ROLE_LABELS, type TokenClaims } from "@/features/auth/jwt";

import { sectionsForRole, type NavItem } from "./nav-config";
import { PresenceDot } from "./PresenceDot";
import { useAccountIdentity } from "./use-account-identity";

const ITEM_CLASS =
  "relative flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-150";

function SidebarItem({
  item,
  onNavigate,
}: {
  item: NavItem;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;

  if (!item.to) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            aria-disabled="true"
            className={`${ITEM_CLASS} cursor-not-allowed text-sidebar-foreground/55`}
          >
            <Icon className="size-[18px]" aria-hidden />
            {item.label}
            <span className="ml-auto rounded-sm bg-sidebar-hover px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-sidebar-foreground/70 uppercase">
              Bientôt
            </span>
          </span>
        </TooltipTrigger>
        <TooltipContent side="right">
          Cette page sera disponible prochainement.
        </TooltipContent>
      </Tooltip>
    );
  }

  return (
    <NavLink
      to={item.to}
      onClick={onNavigate}
      // The pointer or the focus on the link: the page starts loading before the click.
      onPointerEnter={() => preloadPage(item.to as string)}
      onFocus={() => preloadPage(item.to as string)}
      onTouchStart={() => preloadPage(item.to as string)}
      className={({ isActive }) =>
        isActive
          ? `${ITEM_CLASS} bg-primary-soft text-primary before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-r before:bg-primary`
          : `${ITEM_CLASS} text-sidebar-foreground hover:bg-sidebar-hover hover:text-sidebar-foreground-strong`
      }
    >
      <Icon className="size-[18px]" aria-hidden />
      {item.label}
    </NavLink>
  );
}

type AppSidebarProps = {
  user: TokenClaims;
  /** Called after a link is clicked (closes the mobile menu). */
  onNavigate?: () => void;
};

export function AppSidebar({ user, onNavigate }: AppSidebarProps) {
  const identity = useAccountIdentity(user);
  return (
    <div className="flex h-full flex-col border-r border-sidebar-border bg-sidebar">
      <div className="relative border-b border-sidebar-border px-5 py-5">
        <img
          src={primebankLogo}
          alt="PrimeBank"
          className="h-7 w-auto dark:hidden"
        />
        <img
          src={primebankLogoWhite}
          alt="PrimeBank"
          className="hidden h-7 w-auto dark:block"
        />
        <p className="mt-1.5 pl-px text-xs text-sidebar-foreground">
          Time Manager
        </p>
      </div>

      <nav
        aria-label="Navigation principale"
        className="relative flex-1 overflow-y-auto px-3 py-2"
      >
        {sectionsForRole(user.role).map((section) => (
          <div key={section.label}>
            <p className="px-3 pt-5 pb-2 text-[11px] font-semibold tracking-wider text-sidebar-foreground/60 uppercase">
              {section.label}
            </p>
            <ul className="flex flex-col gap-0.5">
              {section.items.map((item) => (
                <li key={item.label}>
                  <SidebarItem item={item} onNavigate={onNavigate} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="relative flex items-center gap-3 border-t border-sidebar-border p-4">
        <span
          aria-hidden
          className="relative flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-[13px] font-semibold text-primary-foreground"
        >
          {identity.initials}
          <PresenceDot userId={user.user_id} />
        </span>
        <div className="min-w-0 leading-tight">
          <p
            className="truncate text-[13px] font-medium text-sidebar-foreground-strong"
            title={user.email}
          >
            {identity.name}
          </p>
          <p className="text-xs text-sidebar-foreground">
            {ROLE_LABELS[user.role]}
          </p>
        </div>
      </div>
    </div>
  );
}
