import {
  Ban,
  Building2,
  CalendarDays,
  Laptop,
  LogOut,
  Moon,
  UserX,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import type { Pole } from "@/features/users/types";
import { formatTime } from "@/lib/day";

import type { PresenceEntry, PresenceStatus } from "./types";

/**
 * Display rules for each status. Colour is never the only signal: every
 * status also has an icon and a text label.
 */
export const STATUS_META: Record<
  PresenceStatus,
  {
    label: string;
    description: string;
    icon: LucideIcon;
    swatch: string;
    badge: string;
  }
> = {
  office: {
    label: "Présent au bureau",
    description: "Pointage ouvert en présentiel.",
    icon: Building2,
    swatch: "bg-emerald-500",
    badge:
      "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  },
  remote: {
    label: "En télétravail",
    description: "Pointage ouvert en télétravail.",
    icon: Laptop,
    swatch: "bg-blue-500",
    badge: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200",
  },
  leave: {
    label: "En congé",
    description: "Congé ou absence planifiée couvrant aujourd'hui.",
    icon: CalendarDays,
    swatch: "bg-violet-500",
    badge:
      "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200",
  },
  unavailable: {
    label: "Indisponible",
    description:
      "Absence dont le motif est confidentiel. Aucun détail affiché.",
    icon: Ban,
    swatch: "bg-orange-500",
    badge:
      "bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200",
  },
  left: {
    label: "Départ pointé",
    description: "Départ pointé aujourd'hui : journée finie, ou pause.",
    icon: LogOut,
    swatch: "bg-teal-500",
    badge: "bg-teal-100 text-teal-900 dark:bg-teal-950 dark:text-teal-200",
  },
  off: {
    label: "Férié ou repos",
    description: "Jour férié ou week-end, sans travail prévu.",
    icon: Moon,
    swatch: "bg-indigo-500",
    badge:
      "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200",
  },
  absent: {
    label: "Absent",
    description: "Aucun pointage aujourd'hui, sans absence déclarée.",
    icon: UserX,
    swatch: "bg-slate-400",
    badge: "bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200",
  },
};

/** Order used by the legend, the counters and the status filter. */
export const STATUS_ORDER: PresenceStatus[] = [
  "office",
  "remote",
  "leave",
  "unavailable",
  "left",
  "off",
  "absent",
];

export type PresenceSummary = {
  total: number;
  counts: Record<PresenceStatus, number>;
  /** Present at the office or teleworking. */
  present: number;
  /** Rounded share of present people among the visible accounts, 0 to 100. */
  percent: number;
};

/** Counters computed from the entries; nothing here is a fixed number. */
export function summarizePresence(entries: PresenceEntry[]): PresenceSummary {
  const counts: Record<PresenceStatus, number> = {
    office: 0,
    remote: 0,
    leave: 0,
    unavailable: 0,
    left: 0,
    off: 0,
    absent: 0,
  };
  for (const entry of entries) {
    counts[entry.status] += 1;
  }
  const total = entries.length;
  const present = counts.office + counts.remote;
  return {
    total,
    counts,
    present,
    percent: total === 0 ? 0 : Math.round((present / total) * 100),
  };
}

export type PresenceFilters = {
  query: string;
  pole: Pole | "all";
  status: PresenceStatus | "all";
  manager: string | "all";
};

export const DEFAULT_FILTERS: PresenceFilters = {
  query: "",
  pole: "all",
  status: "all",
  manager: "all",
};

const normalise = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/** Keeps the entries matching every active filter. */
export function filterPresence(
  entries: PresenceEntry[],
  filters: PresenceFilters,
): PresenceEntry[] {
  const query = normalise(filters.query);
  return entries.filter((entry) => {
    if (query) {
      const haystack = normalise(`${entry.first_name} ${entry.last_name}`);
      if (!haystack.includes(query)) return false;
    }
    if (filters.pole !== "all" && entry.pole !== filters.pole) return false;
    if (filters.status !== "all" && entry.status !== filters.status)
      return false;
    if (
      filters.manager !== "all" &&
      !entry.managers.includes(filters.manager)
    ) {
      return false;
    }
    return true;
  });
}

/** Distinct manager names among the entries, for the manager filter. */
export function managerOptions(entries: PresenceEntry[]): string[] {
  const names = new Set<string>();
  for (const entry of entries) {
    for (const manager of entry.managers) names.add(manager);
  }
  return [...names].sort((a, b) => a.localeCompare(b, "fr"));
}

/**
 * HH:mm on the clock of Paris for an ISO datetime, or an em dash when there
 * is none. Never the computer's zone: a manager abroad sees company hours.
 */
export function formatClockTime(iso: string | null): string {
  return iso ? formatTime(iso) : "—";
}

/**
 * Whether the arrival and departure times are shown: at work, or gone after
 * clocking out. Absences carry no times, so nothing hints at them.
 */
export const showsClockTimes = (status: PresenceStatus) =>
  status === "office" || status === "remote" || status === "left";
