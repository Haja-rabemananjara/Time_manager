import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const FILE = "/public/service-worker.js";

type Handler = (event: unknown) => void;

/** Runs the real file with a fake worker scope, and returns its handlers. */
async function start(windows: unknown[]) {
  const handlers: Record<string, Handler> = {};
  const clients = {
    claim: vi.fn(),
    matchAll: vi.fn().mockResolvedValue(windows),
    openWindow: vi.fn(),
  };
  vi.stubGlobal("self", {
    clients,
    skipWaiting: vi.fn(),
    addEventListener: (type: string, handler: Handler) => {
      handlers[type] = handler;
    },
  });
  vi.resetModules();
  await import(/* @vite-ignore */ FILE);
  return { handlers, clients };
}

async function click(handler: Handler, url?: string) {
  let done: unknown;
  handler({
    notification: { close: vi.fn(), data: url ? { url } : undefined },
    waitUntil: (promise: unknown) => {
      done = promise;
    },
  });
  await done;
}

describe("service worker, click on a notification", () => {
  const open = { focus: vi.fn(), postMessage: vi.fn(), navigate: vi.fn() };
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.unstubAllGlobals());

  it("asks the open window to change page, without reloading it", async () => {
    const { handlers, clients } = await start([open]);
    await click(handlers.notificationclick, "/planning");

    expect(open.postMessage).toHaveBeenCalledWith({
      type: "navigate",
      url: "/planning",
    });
    expect(open.focus).toHaveBeenCalled();
    expect(open.navigate).not.toHaveBeenCalled();
    expect(clients.openWindow).not.toHaveBeenCalled();
  });

  it("opens a window when the app is closed", async () => {
    const { handlers, clients } = await start([]);
    await click(handlers.notificationclick);
    expect(clients.openWindow).toHaveBeenCalledWith("/accueil");
  });
});
