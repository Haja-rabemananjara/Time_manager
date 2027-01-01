import { ROLE_LABELS, type Role } from "@/features/auth/jwt";

import type { AuditEntry } from "./types";
import { formatParis } from "./format";

/** One line of the details panel: "Personne : Alan Turing". */
export type DetailLine = { label: string; value: string };

const CHANGE_LABELS: Record<string, string> = {
  created: "Création",
  updated: "Modification",
  deleted: "Suppression",
  added: "Ajout à l'équipe",
  removed: "Retrait de l'équipe",
  remote_approved: "Télétravail accepté",
  remote_rejected: "Télétravail refusé",
  remote_pending: "Télétravail en attente",
};

const DECISION_LABELS: Record<string, string> = {
  approved: "Acceptée",
  rejected: "Refusée",
};

const SCOPE_LABELS: Record<string, string> = {
  team: "Une équipe",
  user: "Une personne",
};

const FIELD_LABELS: Record<string, string> = {
  email: "adresse e-mail",
  first_name: "prénom",
  last_name: "nom",
  pole: "pôle",
  name: "nom",
  description: "description",
};

/** Keys whose value is an internal identifier the reader cannot use. */
const HIDDEN_KEYS = new Set(["original_clock", "resulting_clock"]);

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** "2026-11-24" -> "24/11/2026"; any other value is left alone. */
function day(value: string): string {
  if (!ISO_DAY.test(value)) return value;
  const [year, month, date] = value.split("-");
  return `${date}/${month}/${year}`;
}

function text(value: unknown): string {
  if (Array.isArray(value)) return value.map(String).join(", ");
  return String(value);
}

/** A person or team by name, or "Introuvable" once it no longer exists. */
function named(entry: AuditEntry, id: unknown): string {
  return entry.names[String(id)] ?? "Introuvable";
}

const role = (value: unknown) => ROLE_LABELS[value as Role] ?? text(value);

/** Label of each key, when it depends on what the line is about. */
function labelFor(entry: AuditEntry, key: string): string {
  const fromTo = {
    User: ["Ancien rôle", "Nouveau rôle"],
    Team: ["Ancien manager", "Nouveau manager"],
    Report: ["Du", "Au"],
  }[entry.entity_type];
  if (fromTo && key === "from") return fromTo[0];
  if (fromTo && key === "to") return fromTo[1];
  // A refused correction changed nothing: these times were only asked for.
  const after = entry.details.decision === "rejected" ? "demandé" : "après";
  if (key === "after_in") {
    return after === "après" ? "Arrivée après" : "Arrivée demandée";
  }
  if (key === "after_out") return `Départ ${after}`;
  return (
    {
      user: "Personne",
      before_in: "Arrivée avant",
      before_out: "Départ avant",
      manager: "Manager",
      role: "Rôle",
      change: "Changement",
      decision: "Décision",
      start_date: "Début",
      end_date: "Fin",
      weekly_hours: "Heures par semaine",
      is_active: "Compte",
      fields: "Champs modifiés",
      scope: "Périmètre",
      format: "Format",
    }[key] ?? key
  );
}

function valueFor(entry: AuditEntry, key: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  switch (key) {
    case "before_in":
    case "before_out":
    case "after_in":
    case "after_out":
      return formatParis(text(value));
    case "user":
    case "manager":
      return named(entry, value);
    case "from":
    case "to":
      if (entry.entity_type === "Team") return named(entry, value);
      if (entry.entity_type === "User") return role(value);
      return day(text(value));
    case "role":
      return role(value);
    case "change":
      return CHANGE_LABELS[text(value)] ?? text(value);
    case "decision":
      return DECISION_LABELS[text(value)] ?? text(value);
    case "scope":
      return SCOPE_LABELS[text(value)] ?? text(value);
    case "format":
      return text(value).toUpperCase();
    case "is_active":
      return value ? "Réactivé" : "Désactivé";
    case "weekly_hours":
      return `${Number(value).toLocaleString("fr-FR")} h`;
    case "fields": {
      const names = (Array.isArray(value) ? value : [value]).map(
        (field) => FIELD_LABELS[String(field)] ?? String(field),
      );
      const joined = names.join(", ");
      return joined.charAt(0).toUpperCase() + joined.slice(1);
    }
    default:
      return day(text(value));
  }
}

/** Reading order of the known keys; the database returns them in its own. */
const KEY_ORDER = [
  "user",
  "manager",
  "role",
  "change",
  "decision",
  "before_in",
  "before_out",
  "after_in",
  "after_out",
  "is_active",
  "fields",
  "format",
  "scope",
  "from",
  "to",
  "weekly_hours",
  "start_date",
  "end_date",
];

const rank = (key: string) => {
  const index = KEY_ORDER.indexOf(key);
  return index === -1 ? KEY_ORDER.length : index;
};

/** The details of a line, as labelled sentences instead of raw JSON. */
export function describeDetails(entry: AuditEntry): DetailLine[] {
  return Object.entries(entry.details ?? {})
    .filter(([key]) => !HIDDEN_KEYS.has(key))
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([key, value]) => ({
      label: labelFor(entry, key),
      value: valueFor(entry, key, value),
    }));
}

/** The target when it still has a name, else the person the line concerns. */
function targetId(entry: AuditEntry): string | null {
  const ids = [entry.entity_id, entry.details?.user];
  const known = ids.find((id) => id && entry.names[String(id)]);
  return known ? String(known) : null;
}

/**
 * Who or what the line is about: the target by name ("Équipe démo 03"), else
 * the person it concerns (the owner of an absence or a planning slot), else null.
 */
export function targetName(entry: AuditEntry): string | null {
  const id = targetId(entry);
  return id ? entry.names[id] : null;
}

/**
 * Page that shows the target, or null when there is nothing left to open.
 * The address carries the identifier only, never a name or an e-mail.
 */
export function targetPath(entry: AuditEntry): string | null {
  const id = targetId(entry);
  if (!id) return null;
  const scope = entry.details?.scope;
  const isOwner = id !== entry.entity_id;
  if (isOwner || entry.entity_type === "User" || scope === "user") {
    return `/utilisateurs?compte=${id}`;
  }
  if (entry.entity_type === "Team" || scope === "team") {
    return `/equipes?equipe=${id}`;
  }
  return null;
}
