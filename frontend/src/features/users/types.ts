import type { Role } from "@/features/auth/jwt";

export type Pole =
  | "technical"
  | "customer_support"
  | "compliance"
  | "marketing"
  | "research_development";

/** A user as returned by GET /api/v1/users/ (see backend UserSerializer). */
export type User = {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  phone: string;
  role: Role;
  pole: Pole | "";
  is_active: boolean;
  avatar: string | null;
  date_joined: string;
};

export type Page<T> = {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
};

export const POLE_LABELS: Record<Pole, string> = {
  technical: "Technique",
  customer_support: "Support client",
  compliance: "Conformité",
  marketing: "Marketing",
  research_development: "R&D",
};

export const PAGE_SIZE = 25;

export function fullName(user: Pick<User, "first_name" | "last_name">) {
  return `${user.first_name} ${user.last_name}`.trim();
}

export function userInitials(user: Pick<User, "first_name" | "last_name">) {
  return `${user.first_name[0] ?? ""}${user.last_name[0] ?? ""}`.toUpperCase();
}
