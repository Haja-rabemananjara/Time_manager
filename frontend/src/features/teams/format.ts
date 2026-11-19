import type { TeamPerson } from "./types";

export function personName(person: TeamPerson): string {
  const name = `${person.first_name} ${person.last_name}`.trim();
  return name || person.email;
}

export function personInitials(person: TeamPerson): string {
  const letters = `${person.first_name[0] ?? ""}${person.last_name[0] ?? ""}`;
  return (letters || person.email[0] || "?").toUpperCase();
}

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

export function avatarTone(id: string): string {
  let sum = 0;
  for (const char of id) sum += char.charCodeAt(0);
  return AVATAR_TONES[sum % AVATAR_TONES.length];
}

const NBSP = String.fromCharCode(0xa0);

export function formatHours(hours: number): string {
  return `${hours.toLocaleString("fr-FR", { maximumFractionDigits: 1 })}${NBSP}h`;
}
