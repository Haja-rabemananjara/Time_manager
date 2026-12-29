import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";

import {
  approveCorrection,
  createCorrection,
  listCorrections,
  rejectCorrection,
} from "./api";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

const DRAFT = {
  original_clock_id: "c1",
  proposed_clock_in: "2026-12-15T07:02:00.000Z",
  proposed_clock_out: "2026-12-15T16:30:00.000Z",
  reason: "Oubli de pointage en partant",
};

describe("corrections api", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lists my pending requests", async () => {
    mockedFetch.mockResolvedValue(
      json({ next: null, results: [{ id: "r1" }] }),
    );
    expect(await listCorrections("mine", "pending")).toEqual([{ id: "r1" }]);
    const [path] = mockedFetch.mock.calls[0];
    expect(path).toContain("/v1/corrections/?scope=mine&status=pending");
  });

  it("lists the team's requests without a status filter", async () => {
    mockedFetch.mockResolvedValue(json({ next: null, results: [] }));
    await listCorrections("team");
    const [path] = mockedFetch.mock.calls[0];
    expect(path).toContain("scope=team");
    expect(path).not.toContain("status=");
  });

  it("sends a request", async () => {
    mockedFetch.mockResolvedValue(json({ id: "r1" }, 201));
    await createCorrection(DRAFT);
    expect(mockedFetch).toHaveBeenCalledWith("/v1/corrections/", {
      method: "POST",
      body: JSON.stringify(DRAFT),
    });
  });

  it("approves and refuses with a comment", async () => {
    mockedFetch.mockImplementation(async () => json({ id: "r1" }));
    await approveCorrection("r1");
    await rejectCorrection("r1", "Heure fausse");
    expect(
      mockedFetch.mock.calls.map(([path, init]) => [path, init?.body]),
    ).toEqual([
      ["/v1/corrections/r1/approve/", "{}"],
      [
        "/v1/corrections/r1/reject/",
        JSON.stringify({ comment: "Heure fausse" }),
      ],
    ]);
  });

  it("gives the server's reason when it refuses", async () => {
    mockedFetch.mockResolvedValue(
      json(
        {
          error: {
            code: "invalid",
            message: "Le départ doit être après l'arrivée.",
          },
        },
        400,
      ),
    );
    await expect(createCorrection(DRAFT)).rejects.toThrow(
      "Le départ doit être après l'arrivée.",
    );
  });

  it("falls back to the status without a readable answer", async () => {
    mockedFetch.mockResolvedValue(new Response("<html>", { status: 502 }));
    await expect(approveCorrection("r1")).rejects.toThrow("HTTP 502");
    mockedFetch.mockResolvedValue(json({}, 409));
    await expect(approveCorrection("r1")).rejects.toThrow("HTTP 409");
  });
});
