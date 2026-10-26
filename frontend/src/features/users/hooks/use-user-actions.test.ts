import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";

import { ApiError, useUserActions } from "./use-user-actions";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

const values = {
  first_name: "Marie",
  last_name: "Dupont",
  email: "marie.dupont@primebank.fr",
  phone: "",
  role: "employee" as const,
  pole: "" as const,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

describe("useUserActions", () => {
  afterEach(() => mockedFetch.mockReset());

  it("sends each action to the right route", async () => {
    mockedFetch.mockImplementation(async () => json({ id: "u1" }));
    const { result } = renderHook(() => useUserActions());

    await act(() => result.current.createUser(values));
    expect(mockedFetch).toHaveBeenLastCalledWith("/v1/users/", {
      method: "POST",
      body: JSON.stringify(values),
    });

    await act(() => result.current.updateUser("u1", { phone: "0601020304" }));
    expect(mockedFetch).toHaveBeenLastCalledWith("/v1/users/u1/", {
      method: "PATCH",
      body: JSON.stringify({ phone: "0601020304" }),
    });

    await act(() => result.current.reactivateUser("u1"));
    expect(mockedFetch).toHaveBeenLastCalledWith("/v1/users/u1/", {
      method: "PATCH",
      body: JSON.stringify({ is_active: true }),
    });

    mockedFetch.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await act(async () => {
      expect(await result.current.deactivateUser("u1")).toBeNull();
    });
    expect(mockedFetch).toHaveBeenLastCalledWith("/v1/users/u1/", {
      method: "DELETE",
      body: undefined,
    });
  });

  it("maps the field errors of a 400 response", async () => {
    mockedFetch.mockResolvedValue(
      json({ email: ["Un compte existe déjà avec cet email."] }, 400),
    );
    const { result } = renderHook(() => useUserActions());
    const error = await result.current.createUser(values).catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.fields.email).toBe("Un compte existe déjà avec cet email.");
  });

  it("shows the message of the API error envelope", async () => {
    mockedFetch.mockResolvedValue(
      json(
        {
          error: {
            code: "invalid",
            message: "Un compte existe déjà avec cet email.",
          },
        },
        400,
      ),
    );
    const { result } = renderHook(() => useUserActions());
    const error = await result.current.createUser(values).catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.message).toBe("Un compte existe déjà avec cet email.");
    expect(error.fields).toEqual({});
  });

  it("explains a refused action and a server error", async () => {
    const { result } = renderHook(() => useUserActions());

    mockedFetch.mockResolvedValueOnce(json({}, 403));
    await expect(result.current.deactivateUser("u1")).rejects.toThrow(
      "Vous n'avez pas les droits pour cette action.",
    );

    mockedFetch.mockResolvedValueOnce(json({}, 500));
    await expect(result.current.updateUser("u1", {})).rejects.toThrow(
      "Le serveur n'a pas pu enregistrer. Réessayez.",
    );
  });
});
