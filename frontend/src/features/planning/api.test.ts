import { afterEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";

import {
  createSlot,
  deleteSlot,
  fetchAll,
  SlotError,
  TruncatedListError,
  updateSlot,
} from "./api";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status });

const input = {
  user_id: "u1",
  date: "2026-10-19",
  planned_start: "09:00",
  planned_end: "17:00",
  type: "work" as const,
  work_mode: "office" as const,
};

describe("planning api", () => {
  afterEach(() => mockedFetch.mockReset());

  it("reads every page of a list", async () => {
    mockedFetch
      .mockResolvedValueOnce(json({ next: "page-2", results: [1, 2] }))
      .mockResolvedValueOnce(json({ next: null, results: [3] }));
    const rows = await fetchAll<number>("/v1/schedules/", { user: "u1" });
    expect(rows).toEqual([1, 2, 3]);
    expect(mockedFetch).toHaveBeenNthCalledWith(
      1,
      "/v1/schedules/?user=u1&page=1&page_size=100",
    );
    expect(mockedFetch).toHaveBeenNthCalledWith(
      2,
      "/v1/schedules/?user=u1&page=2&page_size=100",
    );
  });

  it("fails rather than return a truncated list", async () => {
    mockedFetch.mockImplementation(async () =>
      json({ next: "more", results: [1] }),
    );
    const error = await fetchAll("/v1/schedules/").catch((caught) => caught);
    expect(error).toBeInstanceOf(TruncatedListError);
    expect(error.message).toContain("Réduisez la période demandée.");
    expect(mockedFetch).toHaveBeenCalledTimes(20);
  });

  it("fails when a page cannot be read", async () => {
    mockedFetch.mockResolvedValue(new Response(null, { status: 500 }));
    await expect(fetchAll("/v1/absences/")).rejects.toThrow("HTTP 500");
  });

  it("sends creations, changes and deletions", async () => {
    mockedFetch.mockResolvedValue(new Response(null, { status: 204 }));
    await createSlot(input);
    await updateSlot("s1", { planned_end: "18:00" });
    await deleteSlot("s1");
    expect(mockedFetch.mock.calls).toEqual([
      ["/v1/schedules/", { method: "POST", body: JSON.stringify(input) }],
      [
        "/v1/schedules/s1/",
        { method: "PATCH", body: JSON.stringify({ planned_end: "18:00" }) },
      ],
      ["/v1/schedules/s1/", { method: "DELETE", body: undefined }],
    ]);
  });

  it.each([
    [409, null, "Ce créneau chevauche un autre créneau de la même journée."],
    [403, null, "Vous ne pouvez pas planifier cette personne."],
    [
      400,
      {
        error: { code: "invalid", message: "La fin doit être après le début." },
      },
      "La fin doit être après le début.",
    ],
    [400, {}, "Certains champs sont à corriger."],
    [500, null, "Le serveur n'a pas pu enregistrer. Réessayez."],
  ])("explains a %i answer", async (status, body, message) => {
    mockedFetch.mockResolvedValue(
      body ? json(body, status) : new Response(null, { status }),
    );
    const error = await createSlot(input).catch((caught) => caught);
    expect(error).toBeInstanceOf(SlotError);
    expect(error.message).toBe(message);
  });
});
