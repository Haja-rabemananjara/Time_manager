import { ROLE_LABELS } from "@/features/auth/jwt";

import { POLE_LABELS, type User } from "./types";

export type SortKey = "last_name" | "role" | "pole" | "is_active";
export type Sort = { key: SortKey; desc: boolean };

export const DEFAULT_SORT: Sort = { key: "last_name", desc: false };

/** DRF ordering parameter for the API, e.g. "-last_name". */
export function toOrdering(sort: Sort): string {
  return `${sort.desc ? "-" : ""}${sort.key}`;
}

/** Clicking the active column flips the direction, another column starts ascending. */
export function nextSort(current: Sort, key: SortKey): Sort {
  return current.key === key
    ? { key, desc: !current.desc }
    : { key, desc: false };
}

function sortValue(user: User, key: SortKey): string {
  switch (key) {
    case "last_name":
      return `${user.last_name} ${user.first_name}`;
    case "role":
      return ROLE_LABELS[user.role];
    case "pole":
      return user.pole ? POLE_LABELS[user.pole] : "";
    case "is_active":
      return user.is_active ? "1" : "0";
  }
}

/**
 * Sorts the users of the current page. The API sorts across all pages once
 * it supports `ordering`; sorting the page again here keeps the same order.
 */
export function sortUsers(users: User[], sort: Sort): User[] {
  const factor = sort.desc ? -1 : 1;
  return [...users].sort(
    (a, b) =>
      factor *
      sortValue(a, sort.key).localeCompare(sortValue(b, sort.key), "fr", {
        sensitivity: "base",
      }),
  );
}
