import { afterEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";

import { RequestError, requestRemoteDay } from "./api";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const page = (results: unknown[]) => ({
  count: results.length,
  next: null,
  results,
});

const slot = (overrides: Record<string, unknown>) => ({
  id: "s1",
  date: "2026-11-05",
  planned_start: "09:00:00",
  planned_end: "17:00:00",
  type: "work",
  work_mode: "office",
  remote_status: "",
  ...overrides,
});

/** The day's slots on GET, the given answer on any write. */
function backend(slots: unknown[], written: unknown = {}) {
  mockedFetch.mockImplementation((_input, init) =>
    init?.method ? json(written, 201) : json(page(slots)),
  );
}

const input = {
  userId: "u1",
  date: "2026-11-05",
  start: "08:30",
  end: "16:30",
};
const writes = () => mockedFetch.mock.calls.filter(([, init]) => init?.method);

describe("requestRemoteDay", () => {
  afterEach(() => mockedFetch.mockReset());

  it("turns a planned office day into a request, keeping its hours", async () => {
    backend([slot({})]);
    await requestRemoteDay(input);
    expect(writes()).toEqual([
      [
        "/v1/schedules/s1/remote-request/",
        expect.objectContaining({ method: "POST" }),
      ],
    ]);
  });

  it("creates a remote day when nothing is planned", async () => {
    backend([]);
    await requestRemoteDay(input);
    const [[path, init]] = writes();
    expect(path).toBe("/v1/schedules/");
    expect(JSON.parse(String(init?.body))).toEqual({
      user_id: "u1",
      date: "2026-11-05",
      planned_start: "08:30",
      planned_end: "16:30",
      type: "work",
      work_mode: "remote",
    });
  });

  it("refuses a day already remote", async () => {
    backend([slot({ work_mode: "remote", remote_status: "pending" })]);
    await expect(requestRemoteDay(input)).rejects.toThrow(
      "Ce jour est déjà en télétravail ou demandé.",
    );
    expect(writes()).toEqual([]);
  });

  it("refuses a day off or in training", async () => {
    backend([slot({ type: "training" })]);
    await expect(requestRemoteDay(input)).rejects.toBeInstanceOf(RequestError);
  });

  it("passes on the API message", async () => {
    mockedFetch.mockImplementation((_input, init) =>
      init?.method
        ? json({ error: { message: "Au moins 2 jours sur site." } }, 400)
        : json(page([])),
    );
    await expect(requestRemoteDay(input)).rejects.toThrow(
      "Au moins 2 jours sur site.",
    );
  });
});
