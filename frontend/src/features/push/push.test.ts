import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as api from "./api";
import { usePush } from "./use-push";
import { urlBase64ToUint8Array } from "./vapid";

vi.mock("./api");

const subscription = {
  endpoint: "https://push.example.com/1",
  toJSON: () => ({
    endpoint: "https://push.example.com/1",
    keys: { p256dh: "k", auth: "a" },
  }),
  unsubscribe: vi.fn().mockResolvedValue(true),
};

function stubBrowser(
  permission: NotificationPermission,
  requested = permission,
) {
  const pushManager = {
    getSubscription: vi.fn().mockResolvedValue(null),
    subscribe: vi.fn().mockResolvedValue(subscription),
  };
  const registration = { pushManager };
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      register: vi.fn().mockResolvedValue(registration),
      ready: Promise.resolve(registration),
      getRegistration: vi.fn().mockResolvedValue(registration),
    },
  });
  vi.stubGlobal("PushManager", class {});
  vi.stubGlobal("Notification", {
    permission,
    requestPermission: vi.fn().mockResolvedValue(requested),
  });
  return pushManager;
}

beforeEach(() => {
  vi.resetAllMocks();
  subscription.unsubscribe.mockResolvedValue(true);
});

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "serviceWorker");
});

describe("urlBase64ToUint8Array", () => {
  it("decodes a base64url string", () => {
    expect(Array.from(urlBase64ToUint8Array("AQID"))).toEqual([1, 2, 3]);
    expect(Array.from(urlBase64ToUint8Array("-_8"))).toEqual([251, 255]);
  });
});

describe("usePush", () => {
  it("is unsupported when the browser has no push", async () => {
    const { result } = renderHook(() => usePush());
    expect(result.current.status).toBe("unsupported");
    await act(async () => result.current.enable());
    expect(result.current.status).toBe("unsupported");
  });

  it("starts denied when the permission was refused earlier", () => {
    stubBrowser("denied");
    const { result } = renderHook(() => usePush());
    expect(result.current.status).toBe("denied");
  });

  it("detects an existing subscription", async () => {
    const pushManager = stubBrowser("granted");
    pushManager.getSubscription.mockResolvedValue(subscription);
    const { result } = renderHook(() => usePush());
    await waitFor(() => expect(result.current.status).toBe("subscribed"));
  });

  it("subscribes after the user accepts", async () => {
    const pushManager = stubBrowser("default", "granted");
    vi.mocked(api.fetchPublicKey).mockResolvedValue("AQID");
    vi.mocked(api.subscribeOnServer).mockResolvedValue();
    const { result } = renderHook(() => usePush());

    await act(async () => result.current.enable());

    expect(pushManager.subscribe).toHaveBeenCalledOnce();
    expect(api.subscribeOnServer).toHaveBeenCalledWith({
      endpoint: "https://push.example.com/1",
      keys: { p256dh: "k", auth: "a" },
    });
    expect(result.current.status).toBe("subscribed");
    expect(result.current.error).toBeNull();
  });

  it("falls back quietly when the user refuses", async () => {
    stubBrowser("default", "denied");
    const { result } = renderHook(() => usePush());
    await act(async () => result.current.enable());
    expect(result.current.status).toBe("denied");
    expect(result.current.error).toBeNull();
    expect(api.fetchPublicKey).not.toHaveBeenCalled();
  });

  it("stays off when the prompt is dismissed", async () => {
    stubBrowser("default", "default");
    const { result } = renderHook(() => usePush());
    await act(async () => result.current.enable());
    expect(result.current.status).toBe("default");
  });

  it("shows an error when the server has no push configuration", async () => {
    stubBrowser("default", "granted");
    vi.mocked(api.fetchPublicKey).mockRejectedValue(new Error("HTTP 503"));
    const { result } = renderHook(() => usePush());
    await act(async () => result.current.enable());
    expect(result.current.status).toBe("default");
    expect(result.current.error).toMatch(/Impossible d'activer/);
  });

  it("unsubscribes on the server and in the browser", async () => {
    const pushManager = stubBrowser("granted");
    pushManager.getSubscription.mockResolvedValue(subscription);
    vi.mocked(api.unsubscribeOnServer).mockResolvedValue();
    const { result } = renderHook(() => usePush());
    await waitFor(() => expect(result.current.status).toBe("subscribed"));

    await act(async () => result.current.disable());

    expect(api.unsubscribeOnServer).toHaveBeenCalledWith(subscription.endpoint);
    expect(subscription.unsubscribe).toHaveBeenCalled();
    expect(result.current.status).toBe("default");
  });

  it("reports an error when unsubscribing fails", async () => {
    const pushManager = stubBrowser("granted");
    pushManager.getSubscription.mockResolvedValue(subscription);
    vi.mocked(api.unsubscribeOnServer).mockRejectedValue(new Error("HTTP 500"));
    const { result } = renderHook(() => usePush());
    await waitFor(() => expect(result.current.status).toBe("subscribed"));

    await act(async () => result.current.disable());

    expect(result.current.error).toMatch(/Impossible de désactiver/);
  });
});
