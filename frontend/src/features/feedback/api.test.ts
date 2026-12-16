import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";

import { sendFeedback } from "./api";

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
