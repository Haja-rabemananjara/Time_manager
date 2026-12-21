import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";

import { getFeedback, sendFeedback, setFeedbackStatus } from "./api";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

const SENT = {
  id: "f1",
  category: "idea",
  message: "Un export PDF",
  status: "new",
  created_at: "2026-12-16T09:00:00Z",
};

describe("sendFeedback", () => {
  beforeEach(() => vi.clearAllMocks());

  it("posts the remark and returns what the server kept", async () => {
    mockedFetch.mockResolvedValue(
      new Response(JSON.stringify(SENT), { status: 201 }),
    );
    const sent = await sendFeedback({
      category: "idea",
      message: "Un export PDF",
    });
    expect(sent).toEqual(SENT);
    expect(mockedFetch).toHaveBeenCalledWith("/v1/feedback/", {
      method: "POST",
      body: JSON.stringify({ category: "idea", message: "Un export PDF" }),
    });
  });

  it("gives the server's message when it refuses", async () => {
    const message = "Trop de requêtes. Réessayez dans 3000 secondes.";
    mockedFetch.mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "throttled", message } }), {
        status: 429,
      }),
    );
    await expect(
      sendFeedback({ category: "bug", message: "x" }),
    ).rejects.toThrow(message);
  });

  it("falls back to the status when the answer is not JSON", async () => {
    mockedFetch.mockResolvedValue(new Response("<html>", { status: 502 }));
    await expect(
      sendFeedback({ category: "bug", message: "x" }),
    ).rejects.toThrow("HTTP 502");
  });

  it("falls back to the status when the JSON has no message", async () => {
    mockedFetch.mockResolvedValue(new Response("{}", { status: 400 }));
    await expect(
      sendFeedback({ category: "bug", message: "x" }),
    ).rejects.toThrow("HTTP 400");
  });
});

describe("getFeedback", () => {
  beforeEach(() => vi.clearAllMocks());

  it("asks for one page with only the filters that are set", async () => {
    const page = { count: 0, next: null, previous: null, results: [] };
    mockedFetch.mockResolvedValue(new Response(JSON.stringify(page)));
    expect(await getFeedback({ status: "new", category: "" }, 2)).toEqual(page);
    expect(mockedFetch).toHaveBeenCalledWith(
      "/v1/feedback/?page=2&page_size=20&status=new",
    );
  });

  it("sends the category filter too", async () => {
    mockedFetch.mockResolvedValue(new Response("{}"));
    await getFeedback({ status: "", category: "bug" }, 1);
    expect(mockedFetch).toHaveBeenCalledWith(
      "/v1/feedback/?page=1&page_size=20&category=bug",
    );
  });

  it("fails when the server refuses", async () => {
    mockedFetch.mockResolvedValue(new Response("", { status: 403 }));
    await expect(getFeedback({ status: "", category: "" }, 1)).rejects.toThrow(
      "HTTP 403",
    );
  });
});

describe("setFeedbackStatus", () => {
  beforeEach(() => vi.clearAllMocks());

  it("patches only the status", async () => {
    mockedFetch.mockResolvedValue(new Response(JSON.stringify({ id: "f1" })));
    await setFeedbackStatus("f1", "done");
    expect(mockedFetch).toHaveBeenCalledWith("/v1/feedback/f1/", {
      method: "PATCH",
      body: JSON.stringify({ status: "done" }),
    });
  });

  it("fails when the server refuses", async () => {
    mockedFetch.mockResolvedValue(new Response("", { status: 404 }));
    await expect(setFeedbackStatus("f1", "read")).rejects.toThrow("HTTP 404");
  });
});
