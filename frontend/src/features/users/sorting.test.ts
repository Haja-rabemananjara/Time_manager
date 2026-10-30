import { describe, expect, it } from "vitest";

import { nextSort, sortUsers, toOrdering } from "./sorting";
import type { User } from "./types";

const user = (last_name: string, role: User["role"], is_active = true) =>
  ({ last_name, first_name: "A", role, is_active, pole: "" }) as User;

describe("users sorting", () => {
  it("builds the DRF ordering parameter", () => {
    expect(toOrdering({ key: "last_name", desc: false })).toBe("last_name");
    expect(toOrdering({ key: "role", desc: true })).toBe("-role");
  });

  it("flips the direction on the active column only", () => {
    const sort = { key: "last_name", desc: false } as const;
    expect(nextSort(sort, "last_name")).toEqual({
      key: "last_name",
      desc: true,
    });
    expect(nextSort(sort, "role")).toEqual({ key: "role", desc: false });
  });

  it("sorts by name, accents included", () => {
    const users = [
      user("Martin", "employee"),
      user("Émile", "admin"),
      user("Dupont", "manager"),
    ];
    expect(
      sortUsers(users, { key: "last_name", desc: false }).map(
        (u) => u.last_name,
      ),
    ).toEqual(["Dupont", "Émile", "Martin"]);
    expect(
      sortUsers(users, { key: "last_name", desc: true })[0].last_name,
    ).toBe("Martin");
  });

  it("sorts by role, pole and status labels", () => {
    const anna = { ...user("Anna", "manager"), pole: "it" } as User;
    const bob = { ...user("Bob", "admin", false), pole: "finance" } as User;
    const carl = user("Carl", "employee");
    const names = (key: "role" | "pole" | "is_active") =>
      sortUsers([anna, bob, carl], { key, desc: false }).map(
        (u) => u.last_name,
      );
    // Administrateur, Collaborateur, Manager
    expect(names("role")).toEqual(["Bob", "Carl", "Anna"]);
    // No pole first, then Finance, then IT
    expect(names("pole")).toEqual(["Carl", "Bob", "Anna"]);
    // Deactivated accounts first
    expect(names("is_active")).toEqual(["Bob", "Anna", "Carl"]);
  });
});
