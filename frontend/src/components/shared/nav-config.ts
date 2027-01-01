import {
  ArmchairIcon,
  BarChart3Icon,
  Building2Icon,
  CalendarCheckIcon,
  CalendarDaysIcon,
  ClockIcon,
  InboxIcon,
  LayoutGridIcon,
  MessageSquareTextIcon,
  ScrollTextIcon,
  SettingsIcon,
  SlidersHorizontalIcon,
  SparklesIcon,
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
  /** Roles that see this item. Leave empty for everyone who sees the section. */
  roles?: Role[];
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
      { label: "Mes pointages", icon: ClockIcon, to: "/pointages" },
      { label: "Planning", icon: CalendarDaysIcon, to: "/planning" },
      { label: "Mes demandes", icon: InboxIcon, to: "/demandes" },
      { label: "Plan du bureau", icon: ArmchairIcon, to: "/bureau" },
    ],
  },
  {
    label: "Gestion",
    roles: ["manager", "admin"],
    items: [
      {
        label: "Mon équipe",
        icon: UsersRoundIcon,
        to: "/manager",
        roles: ["manager"],
      },
      {
        label: "Équipes",
        icon: Building2Icon,
        to: "/equipes",
        roles: ["admin"],
      },
      {
        label: "Utilisateurs",
        icon: UsersIcon,
        to: "/utilisateurs",
        roles: ["admin"],
      },
      {
        label: "Avant clôture",
        icon: CalendarCheckIcon,
        to: "/cloture",
        roles: ["admin"],
      },
      {
        label: "Journal d'audit",
        icon: ScrollTextIcon,
        to: "/audit",
        roles: ["admin"],
      },
      {
        label: "Feedback",
        icon: MessageSquareTextIcon,
        to: "/feedback",
        roles: ["admin"],
      },
      {
        label: "Paramètres entreprise",
        icon: SlidersHorizontalIcon,
        to: "/parametres-entreprise",
        roles: ["admin"],
      },
      {
        label: "Rapports",
        icon: BarChart3Icon,
        to: "/rapports",
        roles: ["manager", "admin"],
      },
      {
        label: "Assistant IA",
        icon: SparklesIcon,
        to: "/assistant",
        roles: ["manager", "admin"],
      },
    ],
  },
  {
    label: "Compte",
    items: [
      { label: "Mon profil", icon: UserIcon, to: "/profil" },
      { label: "Paramètres", icon: SettingsIcon, to: "/parametres" },
    ],
  },
];

const allows = (roles: Role[] | undefined, role: Role) =>
  !roles || roles.includes(role);

/** Sections and items visible to a role; empty sections are dropped. */
export function sectionsForRole(role: Role): NavSection[] {
  return NAV_SECTIONS.filter((section) => allows(section.roles, role))
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => allows(item.roles, role)),
    }))
    .filter((section) => section.items.length > 0);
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
