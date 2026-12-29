import { describe, expect, it } from "vitest";

import { slotKind, slotLabel } from "./labels";
import type { Schedule } from "./types";

const base: Schedule = {
  id: "s1",
  user: { id: "u1", email: "a@b.fr", first_name: "Ana", last_name: "B" },
  date: "2026-10-19",
  planned_start: "09:00:00",
  planned_end: "17:00:00",
  type: "work",
  work_mode: "office",
  remote_status: "",
  created_by: "m1",
  created_at: "",
  updated_at: "",
};

describe("slotLabel", () => {
  const manager = { id: "m1", role: "manager" as const };

  it("names the place for a work slot", () => {
    expect(slotLabel(base, manager)).toBe("Bureau");
    expect(slotLabel({ ...base, work_mode: "remote" }, manager)).toBe(
      "Télétravail",
    );
    expect(
      slotLabel(
        { ...base, work_mode: "remote", remote_status: "pending" },
        manager,
      ),
    ).toBe("Télétravail (en attente)");
  });

  it("shows a refused remote day as a day at the office", () => {
    const refused: Schedule = {
      ...base,
      work_mode: "remote",
      remote_status: "rejected",
    };
    expect(slotLabel(refused, manager)).toBe("Bureau (télétravail refusé)");
    expect(slotKind(refused)).toBe("office");
    expect(slotKind({ ...refused, remote_status: "approved" })).toBe("remote");
  });

  it("names the other types", () => {
    expect(slotLabel({ ...base, type: "training" }, manager)).toBe("Formation");
    expect(slotLabel({ ...base, type: "leave" }, manager)).toBe("Congé");
  });

  it("hides a sick leave from the manager only", () => {
    const sick = { ...base, type: "sick" as const };
    expect(slotLabel(sick, manager)).toBe("Absence");
    expect(slotLabel(sick, { id: "u1", role: "employee" })).toBe(
      "Arrêt maladie",
    );
    expect(slotLabel(sick, { id: "x", role: "admin" })).toBe("Arrêt maladie");
  });
});
