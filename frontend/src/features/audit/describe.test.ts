import { describe, expect, it } from "vitest";

import { entry } from "@/test/fixtures/audit";

import { describeDetails, targetName, targetPath } from "./describe";

const ALAN = "33333333-aaaa-bbbb-cccc-000000000003";
const GRACE = "44444444-aaaa-bbbb-cccc-000000000004";
const TEAM = "55555555-aaaa-bbbb-cccc-000000000005";

describe("describeDetails", () => {
  it("names the member added to a team", () => {
    const line = entry({
      action: "team_membership_changed",
      entity_type: "Team",
      entity_id: TEAM,
      details: { user: ALAN, change: "added" },
      names: { [TEAM]: "Support", [ALAN]: "Alan Turing" },
    });
    expect(describeDetails(line)).toEqual([
      { label: "Personne", value: "Alan Turing" },
      { label: "Changement", value: "Ajout à l'équipe" },
    ]);
  });

  it("names the old and new manager of a team", () => {
    const line = entry({
      entity_type: "Team",
      details: { from: ALAN, to: GRACE },
      names: { [ALAN]: "Alan Turing", [GRACE]: "Grace Hopper" },
    });
    expect(describeDetails(line)).toEqual([
      { label: "Ancien manager", value: "Alan Turing" },
      { label: "Nouveau manager", value: "Grace Hopper" },
    ]);
  });

  it("says when a person no longer exists", () => {
    const line = entry({ details: { user: ALAN }, names: {} });
    expect(describeDetails(line)).toEqual([
      { label: "Personne", value: "Introuvable" },
    ]);
  });

  it("writes the roles of a role change in French", () => {
    expect(describeDetails(entry())).toEqual([
      { label: "Ancien rôle", value: "Collaborateur" },
      { label: "Nouveau rôle", value: "Manager" },
    ]);
  });

  it("writes the dates of an absence as days", () => {
    const line = entry({
      entity_type: "Absence",
      details: {
        user: ALAN,
        change: "created",
        start_date: "2026-11-24",
        end_date: "2026-11-26",
      },
      names: { [ALAN]: "Alan Turing" },
    });
    expect(describeDetails(line)).toEqual([
      { label: "Personne", value: "Alan Turing" },
      { label: "Changement", value: "Création" },
      { label: "Début", value: "24/11/2026" },
      { label: "Fin", value: "26/11/2026" },
    ]);
  });

  it("describes an export: period, scope and format", () => {
    const line = entry({
      entity_type: "Report",
      details: {
        format: "pdf",
        scope: "team",
        from: "2026-12-01",
        to: "2026-12-14",
      },
    });
    expect(describeDetails(line)).toEqual([
      { label: "Format", value: "PDF" },
      { label: "Périmètre", value: "Une équipe" },
      { label: "Du", value: "01/12/2026" },
      { label: "Au", value: "14/12/2026" },
    ]);
  });

  it("keeps the reading order whatever order the keys arrive in", () => {
    const line = entry({
      entity_type: "Report",
      details: { to: "2026-12-14", from: "2026-12-01", format: "csv" },
    });
    expect(describeDetails(line).map((item) => item.label)).toEqual([
      "Format",
      "Du",
      "Au",
    ]);
  });

  it("describes the role given at creation and a contract", () => {
    const line = entry({
      entity_type: "WorkContract",
      details: {
        role: "admin",
        weekly_hours: "35.50",
        start_date: "2026-01-05",
      },
    });
    expect(describeDetails(line)).toEqual([
      { label: "Rôle", value: "Administrateur" },
      { label: "Heures par semaine", value: "35,5 h" },
      { label: "Début", value: "05/01/2026" },
    ]);
  });

  it("lists the fields that changed, by name only", () => {
    const line = entry({ details: { fields: ["first_name", "pole"] } });
    expect(describeDetails(line)).toEqual([
      { label: "Champs modifiés", value: "Prénom, pôle" },
    ]);
  });

  it("writes a deactivation and a reactivation", () => {
    expect(describeDetails(entry({ details: { is_active: false } }))).toEqual([
      { label: "Compte", value: "Désactivé" },
    ]);
    expect(describeDetails(entry({ details: { is_active: true } }))).toEqual([
      { label: "Compte", value: "Réactivé" },
    ]);
  });

  it("shows a decision and hides the clock identifiers", () => {
    const line = entry({
      entity_type: "CorrectionRequest",
      details: {
        decision: "approved",
        original_clock: null,
        resulting_clock: ALAN,
      },
    });
    expect(describeDetails(line)).toEqual([
      { label: "Décision", value: "Acceptée" },
    ]);
  });

  it("keeps unknown keys and values readable as they are", () => {
    const line = entry({
      entity_type: "Gizmo",
      details: {
        colour: "blue",
        change: "exploded",
        decision: "maybe",
        scope: "galaxy",
        sizes: [1, 2],
        note: "",
      },
    });
    expect(describeDetails(line)).toEqual([
      { label: "Changement", value: "exploded" },
      { label: "Décision", value: "maybe" },
      { label: "Périmètre", value: "galaxy" },
      { label: "colour", value: "blue" },
      { label: "sizes", value: "1, 2" },
      { label: "note", value: "—" },
    ]);
  });

  it("is empty without details", () => {
    expect(describeDetails(entry({ details: {} }))).toEqual([]);
  });
});

describe("targetName", () => {
  it("names the target when it is a person or a team", () => {
    expect(targetName(entry())).toBe("Alan Turing");
  });

  it("falls back to the person concerned for an absence or a slot", () => {
    const line = entry({
      entity_type: "Absence",
      entity_id: TEAM,
      details: { user: ALAN, change: "created" },
      names: { [ALAN]: "Alan Turing" },
    });
    expect(targetName(line)).toBe("Alan Turing");
  });

  it("is null without a target, or when the target has no name", () => {
    expect(targetName(entry({ entity_id: null }))).toBeNull();
    expect(targetName(entry({ names: {} }))).toBeNull();
  });
});

describe("targetPath", () => {
  const names = { [ALAN]: "Alan Turing", [TEAM]: "Support" };

  it.each([
    ["User", ALAN, {}, `/utilisateurs?compte=${ALAN}`],
    ["Team", TEAM, { user: ALAN }, `/equipes?equipe=${TEAM}`],
    ["Report", TEAM, { scope: "team" }, `/equipes?equipe=${TEAM}`],
    ["Report", ALAN, { scope: "user" }, `/utilisateurs?compte=${ALAN}`],
    ["Assistant", TEAM, { scope: "team" }, `/equipes?equipe=${TEAM}`],
    ["Absence", GRACE, { user: ALAN }, `/utilisateurs?compte=${ALAN}`],
  ])("opens the page behind a %s line (%s)", (type, id, details, path) => {
    const line = entry({ entity_type: type, entity_id: id, details, names });
    expect(targetPath(line)).toBe(path);
  });

  it("is null when the target is gone or has no page", () => {
    expect(targetPath(entry({ names: {} }))).toBeNull();
    expect(targetPath(entry({ entity_id: null, details: {} }))).toBeNull();
    const unknown = entry({ entity_type: "Gizmo", entity_id: ALAN, names });
    expect(targetPath(unknown)).toBeNull();
  });
});
