import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import { queryWrapper } from "@/test/query";

import { useClock, type OpenClock } from "./use-clock";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockApiFetch = vi.mocked(apiFetch);

const openClock: OpenClock = {
  id: "1",
  clock_in: "2026-10-17T06:00:00Z",
  clock_out: null,
  work_mode: "office",
  status: "active",
};

function jsonResponse(data: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: async () => data,
    text: async () => (data === null ? "" : JSON.stringify(data)),
  } as unknown as Response;
}

beforeEach(() => mockApiFetch.mockReset());

describe("useClock", () => {
  it("charge le pointage ouvert au montage", async () => {
    mockApiFetch.mockResolvedValue(jsonResponse(openClock));
    const { result } = renderHook(() => useClock(), {
      wrapper: queryWrapper(),
    });

    expect(result.current.state).toEqual({ status: "loading" });
    await waitFor(() =>
      expect(result.current.state).toEqual({ status: "ready", openClock }),
    );
    expect(mockApiFetch).toHaveBeenCalledWith("/v1/clocks/me/current");
  });

  it("ready avec null quand aucun pointage ouvert", async () => {
    mockApiFetch.mockResolvedValue(jsonResponse(null));
    const { result } = renderHook(() => useClock(), {
      wrapper: queryWrapper(),
    });
    await waitFor(() =>
      expect(result.current.state).toEqual({
        status: "ready",
        openClock: null,
      }),
    );
  });

  it("passe en error si la requête échoue", async () => {
    mockApiFetch.mockResolvedValue(jsonResponse(null, false, 500));
    const { result } = renderHook(() => useClock(), {
      wrapper: queryWrapper(),
    });
    await waitFor(() =>
      expect(result.current.state).toEqual({ status: "error" }),
    );
  });

  it("clockIn POST /v1/clocks/in avec work_mode puis recharge", async () => {
    mockApiFetch.mockResolvedValue(jsonResponse(null));
    const { result } = renderHook(() => useClock(), {
      wrapper: queryWrapper(),
    });
    await waitFor(() => expect(result.current.state.status).toBe("ready"));

    await act(async () => {
      await result.current.clockIn("remote");
    });

    expect(mockApiFetch).toHaveBeenCalledWith("/v1/clocks/in", {
      method: "POST",
      body: JSON.stringify({ work_mode: "remote" }),
    });
    const currentCalls = mockApiFetch.mock.calls.filter(
      ([path]) => path === "/v1/clocks/me/current",
    );
    expect(currentCalls.length).toBeGreaterThanOrEqual(2);
  });

  it("clockOut POST /v1/clocks/out sans body", async () => {
    mockApiFetch.mockResolvedValue(jsonResponse(null));
    const { result } = renderHook(() => useClock(), {
      wrapper: queryWrapper(),
    });
    await waitFor(() => expect(result.current.state.status).toBe("ready"));

    await act(async () => {
      await result.current.clockOut();
    });

    expect(mockApiFetch).toHaveBeenCalledWith("/v1/clocks/out", {
      method: "POST",
      body: undefined,
    });
  });

  it("une action qui échoue rejette et remet pending à false", async () => {
    mockApiFetch.mockImplementation((path) =>
      Promise.resolve(
        path === "/v1/clocks/me/current"
          ? jsonResponse(null)
          : jsonResponse(null, false, 400),
      ),
    );
    const { result } = renderHook(() => useClock(), {
      wrapper: queryWrapper(),
    });
    await waitFor(() => expect(result.current.state.status).toBe("ready"));

    await act(async () => {
      await expect(result.current.clockIn("office")).rejects.toThrow();
    });
    expect(result.current.pending).toBe(false);
  });

  it("pending passe à true pendant l'action puis false après", async () => {
    let resolveOut!: (r: Response) => void;
    const outPromise = new Promise<Response>((r) => (resolveOut = r));
    mockApiFetch.mockImplementation((path) =>
      path === "/v1/clocks/me/current"
        ? Promise.resolve(jsonResponse(null))
        : outPromise,
    );
    const { result } = renderHook(() => useClock(), {
      wrapper: queryWrapper(),
    });
    await waitFor(() => expect(result.current.state.status).toBe("ready"));

    let action!: Promise<unknown>;
    act(() => {
      action = result.current.clockOut();
    });
    expect(result.current.pending).toBe(true); // synchrone, pas de waitFor

    await act(async () => {
      resolveOut(jsonResponse(null));
      await action;
    });
    expect(result.current.pending).toBe(false);
  });
});

describe("useClock at a kiosk", () => {
  const ready = async () => {
    const hook = renderHook(() => useClock(), { wrapper: queryWrapper() });
    await waitFor(() => expect(hook.result.current.state.status).toBe("ready"));
    return hook.result;
  };

  it("sends the kiosk code for the arrival and the departure", async () => {
    mockApiFetch.mockImplementation((path) =>
      Promise.resolve(
        jsonResponse(path === "/v1/clocks/me/current" ? null : openClock),
      ),
    );
    const result = await ready();

    await act(async () => {
      await result.current.clockInAtKiosk("482193");
      await result.current.clockOutAtKiosk("482193");
    });

    expect(mockApiFetch).toHaveBeenCalledWith("/v1/clocks/in", {
      method: "POST",
      body: JSON.stringify({ kiosk_code: "482193" }),
    });
    expect(mockApiFetch).toHaveBeenCalledWith("/v1/clocks/out", {
      method: "POST",
      body: JSON.stringify({ kiosk_code: "482193" }),
    });
  });

  it("rejects with the message of the API", async () => {
    mockApiFetch.mockImplementation((path) =>
      Promise.resolve(
        path === "/v1/clocks/me/current"
          ? jsonResponse(null)
          : jsonResponse(
              {
                error: { code: "invalid_kiosk_code", message: "Code expiré." },
              },
              false,
              400,
            ),
      ),
    );
    const result = await ready();

    await act(async () => {
      await expect(result.current.clockInAtKiosk("000000")).rejects.toThrow(
        "Code expiré.",
      );
    });
  });
});
