import { describe, expect, it } from "vitest";

import { entry } from "@/test/fixtures/audit";

import { summarize } from "./summary";

const TARGET = "22222222-aaaa-bbbb-cccc-000000000002";
const ALAN = "33333333-aaaa-bbbb-cccc-000000000003";
const GRACE = "44444444-aaaa-bbbb-cccc-000000000004";

/** A line by Lauren Ambassa whose target is named "Support". */
const line = (over: Parameters<typeof entry>[0]) =>
  entry({
    names: {
      [TARGET]: "Support",
      [ALAN]: "Alan Turing",
      [GRACE]: "Grace Hopper",
    },
    ...over,
  });

describe("summarize", () => {
  it.each([
    [
      { action: "user_created", details: { role: "employee" } },
      "Lauren Ambassa a créé le compte de Support, avec le rôle collaborateur.",
    ],
    [
      {
        action: "user_updated",
        entity_type: "WorkContract",
        details: {
          user: ALAN,
          weekly_hours: "35.00",
          start_date: "2026-01-05",
        },
      },
      "Lauren Ambassa a enregistré un contrat de 35 h par semaine pour Alan Turing, à partir du 05/01/2026.",
    ],
    [
      { action: "user_updated", details: { is_active: false } },
      "Lauren Ambassa a désactivé le compte de Support.",
    ],
    [
      { action: "user_updated", details: { is_active: true } },
      "Lauren Ambassa a réactivé le compte de Support.",
    ],
    [
      { action: "user_updated", details: { fields: ["first_name", "pole"] } },
      "Lauren Ambassa a modifié le compte de Support (prénom, pôle).",
    ],
    [
      { action: "user_deleted", details: {} },
      "Lauren Ambassa a supprimé le compte de Support.",
    ],
    [
      { action: "user_anonymized", details: {} },
      "Lauren Ambassa a anonymisé le compte de Support : ses données personnelles ont été effacées.",
    ],
    [
      { action: "role_changed", details: { from: "employee", to: "manager" } },
      "Lauren Ambassa a changé le rôle de Support : collaborateur → manager.",
    ],
    [
      { action: "team_created", details: { manager: GRACE } },
      "Lauren Ambassa a créé l'équipe Support, avec Grace Hopper comme manager.",
    ],
    [
      { action: "team_updated", details: { fields: "name" } },
      "Lauren Ambassa a modifié l'équipe Support (nom).",
    ],
    [
      { action: "team_deleted", details: {} },
      "Lauren Ambassa a supprimé l'équipe Support.",
    ],
    [
      { action: "team_manager_reassigned", details: { from: ALAN, to: GRACE } },
      "Lauren Ambassa a confié l'équipe Support à Grace Hopper (manager précédent : Alan Turing).",
    ],
    [
      {
        action: "team_membership_changed",
        details: { user: ALAN, change: "added" },
      },
      "Lauren Ambassa a ajouté Alan Turing à l'équipe Support.",
    ],
    [
      {
        action: "team_membership_changed",
        details: { user: ALAN, change: "removed" },
      },
      "Lauren Ambassa a retiré Alan Turing de l'équipe Support.",
    ],
    [
      {
        action: "leave_decided",
        details: {
          user: ALAN,
          decision: "approved",
          start_date: "2026-12-08",
          end_date: "2026-12-09",
        },
      },
      "Lauren Ambassa a accepté la demande de congé de Alan Turing, du 08/12/2026 au 09/12/2026.",
    ],
    [
      {
        action: "leave_decided",
        details: { user: ALAN, decision: "rejected" },
      },
      "Lauren Ambassa a refusé la demande de congé de Alan Turing.",
    ],
    [
      {
        action: "absence_changed",
        details: {
          user: ALAN,
          change: "created",
          start_date: "2026-12-08",
          end_date: "2026-12-09",
        },
      },
      "Lauren Ambassa a créé une absence de Alan Turing, du 08/12/2026 au 09/12/2026.",
    ],
    [
      { action: "absence_changed", details: { user: ALAN, change: "odd" } },
      "Lauren Ambassa a changé une absence de Alan Turing.",
    ],
    [
      {
        action: "schedule_changed",
        details: { user: ALAN, change: "remote_approved" },
      },
      "Lauren Ambassa a accepté la demande de télétravail de Alan Turing.",
    ],
    [
      {
        action: "schedule_changed",
        details: { user: ALAN, change: "deleted" },
      },
      "Lauren Ambassa a supprimé un créneau du planning de Alan Turing.",
    ],
    [
      { action: "remote_decided", details: { user: ALAN, change: "odd" } },
      "Lauren Ambassa a modifié le planning de Alan Turing.",
    ],
    [
      { action: "clock_marked_incomplete", details: {} },
      "Un pointage a été marqué incomplet : il manque une arrivée ou un départ.",
    ],
    [
      { action: "correction_decided", details: { decision: "approved" } },
      "Lauren Ambassa a accepté une demande de correction de pointage.",
    ],
    [
      { action: "correction_decided", details: { decision: "rejected" } },
      "Lauren Ambassa a refusé une demande de correction de pointage.",
    ],
    [
      {
        action: "data_exported",
        entity_type: "Report",
        details: {
          scope: "team",
          format: "pdf",
          from: "2026-12-01",
          to: "2026-12-14",
        },
      },
      "Lauren Ambassa a exporté le rapport de l'équipe Support en PDF, du 01/12/2026 au 14/12/2026.",
    ],
    [
      {
        action: "data_exported",
        entity_type: "Report",
        details: {
          scope: "user",
          format: "csv",
          from: "2026-12-01",
          to: "2026-12-14",
        },
      },
      "Lauren Ambassa a exporté le rapport de Support en CSV, du 01/12/2026 au 14/12/2026.",
    ],
    [
      {
        action: "data_exported",
        entity_type: "User",
        entity_id: ALAN,
        details: { format: "zip" },
      },
      "Lauren Ambassa a exporté les données personnelles de Alan Turing.",
    ],
    [
      {
        action: "data_exported",
        entity_type: "User",
        actor: ALAN,
        entity_id: ALAN,
        details: { format: "zip" },
      },
      "Lauren Ambassa a téléchargé ses données personnelles.",
    ],
    [
      { action: "assistant_asked", details: { scope: "team" } },
      "Lauren Ambassa a interrogé l'assistant IA sur l'équipe Support. La question elle-même n'est pas conservée.",
    ],
    [
      { action: "login_failed", details: {} },
      "Une tentative de connexion a échoué.",
    ],
    [
      { action: "settings_changed", entity_type: "Gizmo", details: {} },
      "Lauren Ambassa : paramètres modifiés (gizmo).",
    ],
  ])("explains %o", (over, sentence) => {
    expect(summarize(line(over))).toBe(sentence);
  });

  it("names the system when nobody acted, and deleted people and targets", () => {
    const orphan = entry({
      actor_name: null,
      action: "team_membership_changed",
      entity_id: null,
      details: { user: ALAN, change: "added" },
      names: {},
    });
    expect(summarize(orphan)).toBe(
      "Le système a ajouté une personne supprimée à l'équipe une équipe supprimée.",
    );
    expect(
      summarize(entry({ action: "team_deleted", details: {}, names: {} })),
    ).toBe("Lauren Ambassa a supprimé l'équipe un élément supprimé.");
    expect(
      summarize(
        entry({
          action: "team_membership_changed",
          details: { change: "added" },
          names: {},
        }),
      ),
    ).toBe(
      "Lauren Ambassa a ajouté une personne supprimée à l'équipe une équipe supprimée.",
    );
  });
});
