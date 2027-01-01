import { ROLE_LABELS, type Role } from "@/features/auth/jwt";

import { targetName } from "./describe";
import { actionLabel, entityLabel, type AuditEntry } from "./types";

const FIELD_NAMES: Record<string, string> = {
  first_name: "prénom",
  last_name: "nom",
  pole: "pôle",
  name: "nom",
  description: "description",
};

/** "2026-11-24" -> "24/11/2026". */
const day = (value: unknown) => String(value).split("-").reverse().join("/");

const roleOf = (value: unknown) =>
  (ROLE_LABELS[value as Role] ?? String(value)).toLowerCase();

const fieldsOf = (value: unknown) =>
  (Array.isArray(value) ? value : [value])
    .map((field) => FIELD_NAMES[String(field)] ?? String(field))
    .join(", ");

/**
 * What happened, in one plain French sentence:
 * "Léa Admin a ajouté Alan Turing à l'équipe Support."
 * Names come from the line itself; a deleted person reads "une personne
 * supprimée" rather than an identifier.
 */
export function summarize(entry: AuditEntry): string {
  const who = entry.actor_name ?? "Le système";
  const d = entry.details ?? {};
  const name = (id: unknown) =>
    (id && entry.names[String(id)]) || "une personne supprimée";
  const target = targetName(entry) ?? "un élément supprimé";
  const person = name(d.user);
  const period =
    d.start_date && d.end_date
      ? `, du ${day(d.start_date)} au ${day(d.end_date)}`
      : "";

  switch (entry.action) {
    case "user_created":
      return `${who} a créé le compte de ${target}, avec le rôle ${roleOf(d.role)}.`;
    case "user_updated":
      if (entry.entity_type === "WorkContract") {
        return `${who} a enregistré un contrat de ${Number(d.weekly_hours).toLocaleString("fr-FR")} h par semaine pour ${person}, à partir du ${day(d.start_date)}.`;
      }
      if (d.is_active !== undefined) {
        return `${who} a ${d.is_active ? "réactivé" : "désactivé"} le compte de ${target}.`;
      }
      return `${who} a modifié le compte de ${target} (${fieldsOf(d.fields)}).`;
    case "user_deleted":
      return `${who} a supprimé le compte de ${target}.`;
    case "user_anonymized":
      return `${who} a anonymisé le compte de ${target} : ses données personnelles ont été effacées.`;
    case "role_changed":
      return `${who} a changé le rôle de ${target} : ${roleOf(d.from)} → ${roleOf(d.to)}.`;
    case "team_created":
      return `${who} a créé l'équipe ${target}, avec ${name(d.manager)} comme manager.`;
    case "team_updated":
      return `${who} a modifié l'équipe ${target} (${fieldsOf(d.fields)}).`;
    case "team_deleted":
      return `${who} a supprimé l'équipe ${target}.`;
    case "team_manager_reassigned":
      return `${who} a confié l'équipe ${target} à ${name(d.to)} (manager précédent : ${name(d.from)}).`;
    case "team_membership_changed": {
      const team = entry.entity_id
        ? (entry.names[entry.entity_id] ?? "une équipe supprimée")
        : "une équipe supprimée";
      return d.change === "removed"
        ? `${who} a retiré ${person} de l'équipe ${team}.`
        : `${who} a ajouté ${person} à l'équipe ${team}.`;
    }
    case "absence_changed": {
      const verb =
        { created: "créé", updated: "modifié", deleted: "supprimé" }[
          String(d.change)
        ] ?? "changé";
      return `${who} a ${verb} une absence de ${person}${period}.`;
    }
    case "leave_decided":
      return `${who} a ${d.decision === "approved" ? "accepté" : "refusé"} la demande de congé de ${person}${period}.`;
    case "schedule_changed":
    case "remote_decided": {
      const verb = {
        created: "a ajouté un créneau au planning de",
        updated: "a modifié un créneau du planning de",
        deleted: "a supprimé un créneau du planning de",
        remote_approved: "a accepté la demande de télétravail de",
        remote_rejected: "a refusé la demande de télétravail de",
        remote_pending: "a remis en attente la demande de télétravail de",
      }[String(d.change)];
      return verb
        ? `${who} ${verb} ${person}.`
        : `${who} a modifié le planning de ${person}.`;
    }
    case "clock_marked_incomplete":
      return `Un pointage a été marqué incomplet : il manque une arrivée ou un départ.`;
    case "correction_decided":
      return `${who} a ${d.decision === "approved" ? "accepté" : "refusé"} une demande de correction de pointage${d.user ? ` de ${person}` : ""}.`;
    case "data_exported": {
      if (entry.entity_type === "User") {
        return entry.actor === entry.entity_id
          ? `${who} a téléchargé ses données personnelles.`
          : `${who} a exporté les données personnelles de ${target}.`;
      }
      const what = d.scope === "user" ? "de" : "de l'équipe";
      return `${who} a exporté le rapport ${what} ${target} en ${String(d.format).toUpperCase()}, du ${day(d.from)} au ${day(d.to)}.`;
    }
    case "assistant_asked":
      return `${who} a interrogé l'assistant IA sur l'équipe ${target}. La question elle-même n'est pas conservée.`;
    case "login_failed":
      return "Une tentative de connexion a échoué.";
    default:
      return `${who} : ${actionLabel(entry.action).toLowerCase()} (${entityLabel(entry.entity_type).toLowerCase()}).`;
  }
}
