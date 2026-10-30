import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";

import { useChangePassword } from "./use-change-password";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status });

async function changePassword() {
  const { result } = renderHook(() => useChangePassword());
  const outcome = await act(() =>
    result.current.changePassword("old-secret", "new-secret-123"),
  );
  return { outcome, isPending: result.current.isPending };
}

describe("useChangePassword", () => {
  afterEach(() => mockedFetch.mockReset());

  it("sends both passwords and reports a success", async () => {
    mockedFetch.mockResolvedValue(new Response(null, { status: 204 }));
    const { outcome, isPending } = await changePassword();
    expect(outcome).toEqual({ ok: true });
    expect(isPending).toBe(false);
    expect(mockedFetch).toHaveBeenCalledWith("/v1/auth/change-password", {
      method: "POST",
      body: JSON.stringify({
        old_password: "old-secret",
        new_password: "new-secret-123",
      }),
    });
  });

  it("shows the first reason why the new password is refused", async () => {
    mockedFetch.mockResolvedValue(
      json({ new_password: ["Trop court.", "Trop simple."] }, 400),
    );
    expect((await changePassword()).outcome).toEqual({
      ok: false,
      field: "new_password",
      message: "Trop court.",
    });
  });

  it("accepts a single message for the new password", async () => {
    mockedFetch.mockResolvedValue(json({ new_password: "Trop court." }, 400));
    expect((await changePassword()).outcome).toMatchObject({
      field: "new_password",
      message: "Trop court.",
    });
  });

  it("blames the current password for any other 400", async () => {
    mockedFetch.mockResolvedValue(new Response("not json", { status: 400 }));
    expect((await changePassword()).outcome).toEqual({
      ok: false,
      field: "old_password",
      message: "Mot de passe actuel incorrect.",
    });
  });

  it("explains a server error and a network failure", async () => {
    mockedFetch.mockResolvedValueOnce(json({}, 500));
    expect((await changePassword()).outcome).toEqual({
      ok: false,
      message: "Le serveur n'a pas pu enregistrer. Réessayez.",
    });

    mockedFetch.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    expect((await changePassword()).outcome).toEqual({
      ok: false,
      message: "Impossible de joindre le serveur. Vérifiez votre connexion.",
    });
  });
});
