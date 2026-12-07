import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { getMicrosoftIdToken } from "../microsoft";
import { useMicrosoftLogin } from "./use-microsoft-login";

vi.mock("../microsoft", () => ({ getMicrosoftIdToken: vi.fn() }));
const mockedIdToken = vi.mocked(getMicrosoftIdToken);

async function signIn() {
  const { result } = renderHook(() => useMicrosoftLogin());
  let tokens: unknown;
  await act(async () => {
    tokens = await result.current.login();
  });
  return { tokens, error: result.current.error };
}

describe("useMicrosoftLogin", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    [503, "La connexion Microsoft n'est pas disponible pour le moment."],
    [500, "Une erreur est survenue. Réessayez dans un instant."],
  ])("explains a %i response", async (status, message) => {
    mockedIdToken.mockResolvedValue("id-token");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status })),
    );
    expect(await signIn()).toEqual({ tokens: null, error: message });
  });

  it("explains when the Microsoft window fails", async () => {
    mockedIdToken.mockRejectedValue(new Error("popup_window_error"));
    expect(await signIn()).toEqual({
      tokens: null,
      error: "La connexion Microsoft a échoué. Réessayez.",
    });
  });
});
