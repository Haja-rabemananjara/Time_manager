/** One line of GET /api/v1/audit (see backend AuditLogSerializer). */
export type AuditEntry = {
  id: string;
  occurred_at: string;
  actor: string | null;
  actor_name: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  /** Names of the people and teams the line mentions, by UUID. */
  names: Record<string, string>;
  /** Why a correction was asked and decided; null or absent on other lines. */
  explanation?: { reason: string; comment: string } | null;
};

export type AuditPage = {
  count: number;
  next: string | null;
  previous: string | null;
  results: AuditEntry[];
};

/** Server-side filters; an empty string means "not filtered". */
export type AuditFilters = {
  actor: string;
  action: string;
  /** Local Paris day, YYYY-MM-DD, inclusive. */
  from: string;
  to: string;
};

export const EMPTY_FILTERS: AuditFilters = {
  actor: "",
  action: "",
  from: "",
  to: "",
};

export const PAGE_SIZE = 25;

/** Action values are lowercase, exactly as the backend stores and filters them. */
export const ACTION_LABELS: Record<string, string> = {
  user_created: "Utilisateur créé",
  user_updated: "Utilisateur modifié",
  user_deleted: "Utilisateur supprimé",
  user_anonymized: "Utilisateur anonymisé",
  role_changed: "Rôle modifié",
  team_created: "Équipe créée",
  team_updated: "Équipe modifiée",
  team_deleted: "Équipe supprimée",
  team_manager_reassigned: "Manager d'équipe réaffecté",
  team_membership_changed: "Membres d'équipe modifiés",
  absence_changed: "Absence modifiée",
  leave_decided: "Demande de congé tranchée",
  schedule_changed: "Planning modifié",
  remote_decided: "Télétravail tranché",
  clock_marked_incomplete: "Pointage marqué incomplet",
  correction_decided: "Correction tranchée",
  kiosk_changed: "Borne modifiée",
  settings_changed: "Paramètres modifiés",
  data_exported: "Données exportées",
  assistant_asked: "Assistant IA interrogé",
  login_failed: "Connexion échouée",
};

export const ENTITY_LABELS: Record<string, string> = {
  User: "Utilisateur",
  WorkContract: "Contrat",
  Team: "Équipe",
  Absence: "Absence",
  LeaveRequest: "Demande de congé",
  Schedule: "Planning",
  ScheduleTemplate: "Modèle de planning",
  Report: "Rapport",
  Assistant: "Assistant IA",
  Clock: "Pointage",
  CorrectionRequest: "Demande de correction",
};

export const actionLabel = (action: string) => ACTION_LABELS[action] ?? action;
export const entityLabel = (type: string) => ENTITY_LABELS[type] ?? type;
