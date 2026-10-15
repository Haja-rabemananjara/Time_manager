import {
  BarChart3Icon,
  CalendarDaysIcon,
  ClockIcon,
  LayoutGridIcon,
  UserIcon,
  UsersIcon,
  UsersRoundIcon,
  type LucideIcon,
} from "lucide-react";

import type { Role } from "@/features/auth/jwt";

export type NavItem = {
  label: string;
  icon: LucideIcon;
  /** Route of the page. Items without a route are announced as "coming soon". */
  to?: string;
};

export type NavSection = {
  label: string;
  items: NavItem[];
  /** Roles that see this section. Leave empty for everyone. */
  roles?: Role[];
};

export const NAV_SECTIONS: NavSection[] = [
  {
    label: "Menu principal",
    items: [
      { label: "Tableau de bord", icon: LayoutGridIcon, to: "/accueil" },
      { label: "Mes pointages", icon: ClockIcon },
      { label: "Planning", icon: CalendarDaysIcon },
    ],
  },
  {
    label: "Gestion",
    roles: ["manager", "admin"],
    items: [
      { label: "Mon équipe", icon: UsersRoundIcon, to: "/manager" },
      { label: "Utilisateurs", icon: UsersIcon, to: "/utilisateurs" },
      { label: "Rapports", icon: BarChart3Icon },
    ],
  },
  {
    label: "Compte",
    items: [{ label: "Mon profil", icon: UserIcon, to: "/profil" }],
  },
];

export function sectionsForRole(role: Role): NavSection[] {
  return NAV_SECTIONS.filter(
    (section) => !section.roles || section.roles.includes(role),
  );
}

/** Title shown in the top bar for the current address. */
export function titleForPath(pathname: string): string {
  for (const section of NAV_SECTIONS) {
    const item = section.items.find((entry) => entry.to === pathname);
    if (item) return item.label;
  }
  return "PrimeBank";
}

/** "marie.dupont@primebank.fr" -> "MD"; "admin@admin.com" -> "AD". */
export function initialsFromEmail(email: string): string {
  const [name] = email.split("@");
  const parts = name.split(/[._-]+/).filter(Boolean);
  const letters =
    parts.length >= 2 ? parts[0][0] + parts[1][0] : name.slice(0, 2);
  return letters.toUpperCase();
}
