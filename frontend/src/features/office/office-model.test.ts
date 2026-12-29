import { describe, expect, it } from "vitest";

import {
  DESK_COUNT,
  type Desk,
  type Person,
  applyPendingRequests,
  applyPresence,
  buildDesks,
  countDesks,
  filterDesks,
  findDeskOf,
  occupantText,
  unseatedPeople,
} from "./office-model";
import type { PresenceEntry, PresenceStatus } from "./presence/types";

const entry = (id: string, status: PresenceStatus): PresenceEntry => ({
  id,
  first_name: "Prénom",
  last_name: id,
  role: "employee",
  pole: "it",
  status,
  work_mode: status === "office" ? "office" : null,
  arrival: null,
  departure: null,
  teams: [],
  managers: [],
});

describe("applyPresence", () => {
  const people = [
    { id: "u1", first_name: "Alice", last_name: "Martin", pole: "it" as const },
    { id: "u2", first_name: "Bob", last_name: "Durand", pole: "it" as const },
  ];

  it("gives each occupant today's status, matched by account id", () => {
    const desks = applyPresence(buildDesks(people, 3), [
      entry("u1", "office"),
      entry("u2", "remote"),
    ]);

    expect(findDeskOf(desks, "u1")?.occupant?.status).toBe("office");
    expect(findDeskOf(desks, "u2")?.occupant?.status).toBe("remote");
  });

  it("returns the same desks while the presence answer is empty", () => {
    const desks = buildDesks(people, 3);

    expect(applyPresence(desks, [])).toBe(desks);
  });

  it("leaves the status unknown for an account missing from the answer", () => {
    const desks = applyPresence(buildDesks(people, 3), [entry("u1", "leave")]);

    expect(findDeskOf(desks, "u2")?.occupant?.status).toBeUndefined();
  });
});

describe("applyPresence, teams", () => {
  it("gives each occupant the names of their teams", () => {
    const desks = applyPresence(
      buildDesks([person("u1", "Alice", "Martin")], 1),
      [{ ...entry("u1", "office"), teams: ["Plateforme"] }],
    );
    expect(findDeskOf(desks, "u1")?.occupant?.teams).toEqual(["Plateforme"]);
  });
});

describe("applyPendingRequests", () => {
  const desks = buildDesks(
    [person("u1", "Alice", "Martin"), person("u2", "Bob", "Durand")],
    3,
  );

  it("marks the people who wait for an answer", () => {
    const marked = applyPendingRequests(desks, [{ user: { id: "u2" } }]);
    expect(findDeskOf(marked, "u2")?.occupant?.pending).toBe(true);
    expect(findDeskOf(marked, "u1")?.occupant?.pending).toBeFalsy();
  });

  it("returns the same desks when nobody waits", () => {
    expect(applyPendingRequests(desks, [])).toBe(desks);
  });
});

describe("unseatedPeople", () => {
  it("lists the people the plan has no desk for", () => {
    const people = [1, 2, 3].map((n) => person(`${n}`, "P", `${n}`));
    expect(
      unseatedPeople(people, buildDesks(people, 2)).map((p) => p.id),
    ).toEqual(["3"]);
    expect(unseatedPeople(people, buildDesks(people, 3))).toEqual([]);
  });
});

describe("findDeskOf", () => {
  it("returns undefined for an account with no desk in the plan", () => {
    expect(findDeskOf(buildDesks([], 3), "nobody")).toBeUndefined();
  });
});

const person = (
  id: string,
  first_name: string,
  last_name: string,
  pole: Person["pole"] = "it",
): Person => ({ id, first_name, last_name, pole });

const freeDesk: Desk = { id: "desk-01", index: 0, occupant: null };
const takenDesk: Desk = {
  id: "desk-02",
  index: 1,
  occupant: { id: "u1", name: "Marie Dupont", pole: "IT" },
};

describe("buildDesks", () => {
  it("creates one slot per desk and keeps the extra slots free", () => {
    const desks = buildDesks([person("1", "Anna", "Dubois")], 4);
    expect(desks).toHaveLength(4);
    expect(desks.filter((desk) => desk.occupant)).toHaveLength(1);
    expect(desks.filter((desk) => !desk.occupant)).toHaveLength(3);
  });

  it("names slots with two digits, in order", () => {
    const desks = buildDesks([], DESK_COUNT);
    expect(desks[0].id).toBe("desk-01");
    expect(desks[11].id).toBe("desk-12");
  });

  it("seats people grouped by pole then by name", () => {
    const desks = buildDesks(
      [
        person("3", "Zoé", "Martin", "finance"),
        person("1", "Lucas", "Bernard", "it"),
        person("2", "Anna", "Dubois", "it"),
      ],
      5,
    );
    // Pole labels sort first ("Finance" before "IT"), then names.
    expect(desks.map((desk) => desk.occupant?.id ?? null)).toEqual([
      "3",
      "2",
      "1",
      null,
      null,
    ]);
  });

  it("leaves a person without pole with an empty pole label", () => {
    const [desk] = buildDesks([person("1", "Ada", "Lovelace", "")], 1);
    expect(desk.occupant).toEqual({ id: "1", name: "Ada Lovelace", pole: "" });
  });

  it("drops people beyond the number of slots", () => {
    const people = [1, 2, 3].map((n) => person(`${n}`, "P", `${n}`));
    const desks = buildDesks(people, 2);
    expect(desks.filter((desk) => desk.occupant)).toHaveLength(2);
  });

  it("shares seats between groups, up to the limit of each", () => {
    const people = [
      ...Array.from({ length: 10 }, (_, n) =>
        person(`it${n}`, "IT", `${n}`, "it"),
      ),
      ...Array.from({ length: 10 }, (_, n) =>
        person(`fi${n}`, "Fi", `${n}`, "finance"),
      ),
    ];
    const rule = {
      groupOf: (p: Person) => (p.pole === "it" ? 1 : 0),
      perGroup: 3,
    };
    const seated = buildDesks(people, 8, rule).flatMap((desk) =>
      desk.occupant ? [desk.occupant.id] : [],
    );
    expect(seated.filter((id) => id.startsWith("it"))).toHaveLength(3);
    expect(seated.filter((id) => id.startsWith("fi"))).toHaveLength(3);
  });

  it("lets the poles of one group take turns", () => {
    const people = [
      ...Array.from({ length: 5 }, (_, n) =>
        person(`hr${n}`, "Hr", `${n}`, "hr"),
      ),
      ...Array.from({ length: 5 }, (_, n) =>
        person(`cs${n}`, "Cs", `${n}`, "customer_service"),
      ),
    ];
    const rule = { groupOf: () => 0, perGroup: 4 };
    const seated = buildDesks(people, 4, rule).flatMap((desk) =>
      desk.occupant ? [desk.occupant.id] : [],
    );
    expect(seated.filter((id) => id.startsWith("hr"))).toHaveLength(2);
    expect(seated.filter((id) => id.startsWith("cs"))).toHaveLength(2);
  });

  it("leaves every desk free when there is nobody, without made-up people", () => {
    const desks = buildDesks([], DESK_COUNT);
    expect(desks).toHaveLength(DESK_COUNT);
    expect(desks.every((desk) => desk.occupant === null)).toBe(true);
  });

  it("carries the role of the account to its desk", () => {
    const [desk] = buildDesks(
      [{ ...person("1", "Ada", "Lovelace"), role: "manager" }],
      1,
    );
    expect(desk.occupant?.role).toBe("manager");
  });
});

describe("filterDesks", () => {
  const desks = [freeDesk, takenDesk];

  it("returns every desk for 'all'", () => {
    expect(filterDesks(desks, "all")).toEqual(desks);
  });

  it("keeps only free desks for 'free'", () => {
    expect(filterDesks(desks, "free")).toEqual([freeDesk]);
  });

  it("keeps only taken desks for 'taken'", () => {
    expect(filterDesks(desks, "taken")).toEqual([takenDesk]);
  });
});

describe("countDesks", () => {
  it("counts total, free and taken desks", () => {
    expect(countDesks([freeDesk, takenDesk, takenDesk])).toEqual({
      total: 3,
      free: 1,
      taken: 2,
    });
  });
});

describe("occupantText", () => {
  it("says Libre for a free desk", () => {
    expect(occupantText(freeDesk)).toBe("Libre");
  });

  it("shows the name and pole of the occupant", () => {
    expect(occupantText(takenDesk)).toBe("Marie Dupont · IT");
  });

  it("shows only the name when there is no pole", () => {
    const desk: Desk = {
      ...takenDesk,
      occupant: { id: "u2", name: "Ada Lovelace", pole: "" },
    };
    expect(occupantText(desk)).toBe("Ada Lovelace");
  });
});
