import { afterEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";

import { getMfaStatus, secretOf } from "./mfa";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

describe("mfa", () => {
  afterEach(() => vi.clearAllMocks());

  it("reads the key of an otpauth address, in groups of four", () => {
    expect(
      secretOf(
        "otpauth://totp/Time%20Manager:a%40b.c?secret=ABCDEFGHIJKL&issuer=Time%20Manager",
      ),
    ).toBe("ABCD EFGH IJKL");
  });

  it("gives an empty key for an address without one", () => {
    expect(secretOf("otpauth://totp/x")).toBe("");
  });

  it("explains an error the API did not describe", async () => {
    mockedFetch.mockResolvedValue(new Response("oops", { status: 502 }));
    await expect(getMfaStatus()).rejects.toThrow(
      "Une erreur est survenue. Réessayez dans un instant.",
    );
  });
});
