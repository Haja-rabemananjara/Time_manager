import type { Role } from "@/features/auth/jwt";

export type Pole = "it" | "finance" | "hr" | "operations" | "customer_service";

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

export type UserCounts = {
  total: number;
  active: number;
  inactive: number;
  by_role: Record<Role, number>;
};

/** The counters describe a list: a single account opened by a link has none. */
export type UserListPage = Page<User> & { counts?: UserCounts };

export const POLE_LABELS: Record<Pole, string> = {
  it: "IT",
  finance: "Finance",
  hr: "Ressources humaines",
  operations: "Opérations",
  customer_service: "Service client",
};

export const PAGE_SIZE = 25;

export function fullName(user: Pick<User, "first_name" | "last_name">) {
  return `${user.first_name} ${user.last_name}`.trim();
}

export function userInitials(user: Pick<User, "first_name" | "last_name">) {
  return `${user.first_name[0] ?? ""}${user.last_name[0] ?? ""}`.toUpperCase();
}
export type ImportError = {
  line: number;
  field: string | null;
  message: string;
};

export type ImportReport = { created: number; errors: ImportError[] };
