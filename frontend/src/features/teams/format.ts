import type { TeamPerson } from "./types";

/** "Marie Dupont", or the e-mail when the name is empty. */
export function personName(person: TeamPerson): string {
  const name = `${person.first_name} ${person.last_name}`.trim();
  return name || person.email;
}

/** "Agence Paris Opéra" -> "AP". */
export function teamInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
}

const AVATAR_TONES = [
  "bg-primary-soft text-primary",
  "bg-success-soft text-success",
  "bg-warning-soft text-warning",
  "bg-danger-soft text-danger",
  "bg-muted text-muted-foreground",
];

/** Stable avatar colours, so a person keeps the same one everywhere. */
export function avatarTone(id: string): string {
  let sum = 0;
  for (const char of id) sum += char.charCodeAt(0);
  return AVATAR_TONES[sum % AVATAR_TONES.length];
}

/** Keeps a number and its unit on the same line. */
const NBSP = String.fromCharCode(0xa0);

/** 35 -> "35 h", 37.5 -> "37,5 h". */
export function formatHours(hours: number): string {
  return `${hours.toLocaleString("fr-FR", { maximumFractionDigits: 1 })}${NBSP}h`;
}
