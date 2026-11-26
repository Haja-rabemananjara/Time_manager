import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";

import { getAuditLogs, searchActors } from "./api";
import { EMPTY_FILTERS } from "./types";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

describe("audit api", () => {
  beforeEach(() => mockedFetch.mockReset());

  it("only sends the filters that are set", async () => {
    mockedFetch.mockResolvedValue(json({ results: [] }));
    await getAuditLogs(
      { ...EMPTY_FILTERS, action: "login_failed", from: "2026-10-01" },
      3,
    );
    expect(mockedFetch).toHaveBeenCalledWith(
      "/v1/audit?page=3&page_size=25&action=login_failed&from=2026-10-01",
    );
  });

  it("throws on an HTTP error", async () => {
    mockedFetch.mockResolvedValue(json({}, 403));
    await expect(getAuditLogs(EMPTY_FILTERS, 1)).rejects.toThrow("HTTP 403");
    await expect(searchActors("x")).rejects.toThrow("HTTP 403");
  });

  it("searches accounts by term, or lists a few without one", async () => {
    mockedFetch.mockImplementation(async () =>
      json({ results: [{ id: "u1" }] }),
    );
    expect(await searchActors("")).toEqual([{ id: "u1" }]);
    expect(mockedFetch).toHaveBeenLastCalledWith("/v1/users/?page_size=8");
    await searchActors("mar");
    expect(mockedFetch).toHaveBeenLastCalledWith(
      "/v1/users/?page_size=8&search=mar",
    );
  });
});
