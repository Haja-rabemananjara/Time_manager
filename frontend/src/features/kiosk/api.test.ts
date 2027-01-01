import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  fetchKioskCode,
  forgetKioskKey,
  groupCode,
  KioskRevoked,
  readKioskKey,
  saveKioskKey,
  scanUrl,
} from "./api";

const answer = (body: unknown, status = 200) =>
  vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response(JSON.stringify(body), { status }));

describe("kiosk key storage", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it("keeps the key on the device until it is forgotten", () => {
    expect(readKioskKey()).toBeNull();
    saveKioskKey("secret-key");
    expect(readKioskKey()).toBe("secret-key");
    forgetKioskKey();
    expect(readKioskKey()).toBeNull();
  });

  it("survives a browser that refuses the storage", () => {
    const refuse = () => {
      throw new Error("blocked");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(refuse);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(refuse);
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(refuse);

    expect(readKioskKey()).toBeNull();
    expect(() => saveKioskKey("k")).not.toThrow();
    expect(() => forgetKioskKey()).not.toThrow();
  });
});

describe("fetchKioskCode", () => {
  afterEach(() => vi.restoreAllMocks());

  it("asks with the kiosk key and no session", async () => {
    const fetch = answer({ code: "482193", expires_in: 18, kiosk: "Accueil" });

    const data = await fetchKioskCode("secret-key");

    expect(data).toEqual({ code: "482193", expires_in: 18, kiosk: "Accueil" });
    expect(fetch).toHaveBeenCalledWith("/api/v1/kiosks/code", {
      headers: { "X-Kiosk-Key": "secret-key" },
      cache: "no-store",
    });
  });

  it("says the kiosk is revoked on a 401", async () => {
    answer({}, 401);
    await expect(fetchKioskCode("old")).rejects.toBeInstanceOf(KioskRevoked);
  });

  it("fails on any other error", async () => {
    answer({}, 500);
    await expect(fetchKioskCode("k")).rejects.toThrow("HTTP 500");
  });
});

describe("QR helpers", () => {
  it("builds the scan address on the same site", () => {
    expect(scanUrl("482193", "https://timemanager.hajalab.fr")).toBe(
      "https://timemanager.hajalab.fr/scan?c=482193",
    );
    expect(scanUrl("482193")).toBe(`${window.location.origin}/scan?c=482193`);
  });

  it("groups the code by three digits", () => {
    expect(groupCode("482193")).toBe("482 193");
  });
});
