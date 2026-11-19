import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";

import { fetchPublicKey, subscribeOnServer, unsubscribeOnServer } from "./api";

vi.mock("@/lib/api-client");
const mocked = vi.mocked(apiFetch);
const ok = (body: unknown = {}) =>
  new Response(JSON.stringify(body), { status: 200 });
const fail = (status: number) => new Response(null, { status });

beforeEach(() => vi.resetAllMocks());

describe("push api", () => {
  it("reads the public key", async () => {
    mocked.mockResolvedValue(ok({ public_key: "abc" }));
    expect(await fetchPublicKey()).toBe("abc");
    expect(mocked).toHaveBeenCalledWith("/v1/push/keys");
  });

  it("throws when push is not configured", async () => {
    mocked.mockResolvedValue(fail(503));
    await expect(fetchPublicKey()).rejects.toThrow("HTTP 503");
  });

  it("posts the subscription", async () => {
    mocked.mockResolvedValue(ok());
    const payload = { endpoint: "https://e", keys: { p256dh: "k", auth: "a" } };
    await subscribeOnServer(payload);
    expect(mocked).toHaveBeenCalledWith("/v1/push/subscribe", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  });

  it("throws when subscribing fails", async () => {
    mocked.mockResolvedValue(fail(400));
    await expect(
      subscribeOnServer({ endpoint: "x", keys: { p256dh: "k", auth: "a" } }),
    ).rejects.toThrow("HTTP 400");
  });

  it("deletes the subscription", async () => {
    mocked.mockResolvedValue(ok());
    await unsubscribeOnServer("https://e");
    expect(mocked).toHaveBeenCalledWith("/v1/push/subscribe", {
      method: "DELETE",
      body: JSON.stringify({ endpoint: "https://e" }),
    });
  });

  it("throws when unsubscribing fails", async () => {
    mocked.mockResolvedValue(fail(500));
    await expect(unsubscribeOnServer("x")).rejects.toThrow("HTTP 500");
  });
});
