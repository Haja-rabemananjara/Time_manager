import {
  Building2,
  Crown,
  Heart,
  Hourglass,
  Laptop,
  Shield,
  User,
  UserX,
  type LucideIcon,
} from "lucide-react";

import type { RoleFilter, StatusFilter } from "./office-scene/scene-filters";

type FilterMeta = { label: string; description: string; icon: LucideIcon };

/**
 * Label and icon of each filter. The icons are the ones drawn over the people
 * in the scene (office-scene/glyphs.ts), so the buttons are also its legend.
 */
export const STATUS_FILTER_META: Record<StatusFilter, FilterMeta> = {
  present: {
    label: "Présents",
    description: "Personnes au bureau aujourd'hui.",
    icon: Building2,
  },
  remote: {
    label: "Télétravail",
    description: "Personnes qui travaillent à distance aujourd'hui.",
    icon: Laptop,
  },
  absent: {
    label: "Pas au travail",
    description:
      "Personnes en congé, en repos, parties, indisponibles ou absentes.",
    icon: UserX,
  },
  pending: {
    label: "Demandes en attente",
    description:
      "Personnes dont une demande de congé, ou de télétravail dans les 30 prochains jours, attend une réponse.",
    icon: Hourglass,
  },
};

export const ROLE_FILTER_META: Record<RoleFilter, FilterMeta> = {
  manager: {
    label: "Managers",
    description: "Personnes qui ont le rôle de manager.",
    icon: Crown,
  },
  admin: {
    label: "Administrateurs",
    description: "Personnes qui ont le rôle d'administrateur.",
    icon: Shield,
  },
  hr: {
    label: "Ressources humaines",
    description:
      "Personnes du pôle Ressources humaines, quel que soit leur rôle.",
    icon: Heart,
  },
  employee: {
    label: "Employés",
    description: "Collaborateurs des autres pôles, sans rôle particulier.",
    icon: User,
  },
};
