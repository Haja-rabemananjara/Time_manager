import { BrowserAuthErrorCodes } from "@azure/msal-browser";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const msal = vi.hoisted(() => ({
  config: undefined as unknown,
  initialize: vi.fn().mockResolvedValue(undefined),
  loginPopup: vi.fn(),
}));

vi.mock("@azure/msal-browser", async (original) => ({
  ...(await original<typeof import("@azure/msal-browser")>()),
  PublicClientApplication: class {
    constructor(config: unknown) {
      msal.config = config;
    }
    initialize = msal.initialize;
    loginPopup = msal.loginPopup;
  },
}));

describe("microsoft", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("VITE_AZURE_CLIENT_ID", "client-id");
    vi.stubEnv("VITE_AZURE_TENANT_ID", "tenant-id");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("is on only when the app registration is set", async () => {
    const { isMicrosoftLoginEnabled } = await import("./microsoft");
    expect(isMicrosoftLoginEnabled()).toBe(true);
    vi.stubEnv("VITE_AZURE_TENANT_ID", "");
    expect(isMicrosoftLoginEnabled()).toBe(false);
  });

  it("gives the id_token from the Microsoft window", async () => {
    msal.loginPopup.mockResolvedValue({ idToken: "id-token" });
    const { getMicrosoftIdToken } = await import("./microsoft");

    expect(await getMicrosoftIdToken()).toBe("id-token");
    expect(msal.config).toMatchObject({
      auth: {
        clientId: "client-id",
        authority: "https://login.microsoftonline.com/tenant-id",
        redirectUri: `${window.location.origin}/redirect.html`,
      },
    });
    expect(msal.loginPopup).toHaveBeenCalledWith(
      expect.objectContaining({ scopes: ["openid", "profile", "email"] }),
    );
  });

  it("creates the MSAL client once", async () => {
    msal.loginPopup.mockResolvedValue({ idToken: "id-token" });
    msal.initialize.mockClear();
    const { getMicrosoftIdToken } = await import("./microsoft");
    await getMicrosoftIdToken();
    await getMicrosoftIdToken();
    expect(msal.initialize).toHaveBeenCalledTimes(1);
  });

  it("gets the client ready before the click, and the click reuses it", async () => {
    msal.loginPopup.mockResolvedValue({ idToken: "id-token" });
    msal.initialize.mockClear();
    const { prepareMicrosoftLogin, getMicrosoftIdToken } =
      await import("./microsoft");
    prepareMicrosoftLogin();
    await vi.waitFor(() => expect(msal.initialize).toHaveBeenCalledTimes(1));
    await getMicrosoftIdToken();
    expect(msal.initialize).toHaveBeenCalledTimes(1);
  });

  it("prepares nothing when Microsoft sign-in is off", async () => {
    vi.stubEnv("VITE_AZURE_CLIENT_ID", "");
    msal.initialize.mockClear();
    const { prepareMicrosoftLogin } = await import("./microsoft");
    prepareMicrosoftLogin();
    await Promise.resolve();
    expect(msal.initialize).not.toHaveBeenCalled();
  });

  it("tries again on the click when the preparation failed", async () => {
    msal.loginPopup.mockResolvedValue({ idToken: "id-token" });
    msal.initialize.mockClear();
    msal.initialize.mockRejectedValueOnce(new Error("offline"));
    const { prepareMicrosoftLogin, getMicrosoftIdToken } =
      await import("./microsoft");
    prepareMicrosoftLogin();
    await vi.waitFor(() => expect(msal.initialize).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(await getMicrosoftIdToken()).toBe("id-token");
    expect(msal.initialize).toHaveBeenCalledTimes(2);
  });

  it("gives null when the user closes the window", async () => {
    msal.loginPopup.mockRejectedValue({
      errorCode: BrowserAuthErrorCodes.userCancelled,
    });
    const { getMicrosoftIdToken } = await import("./microsoft");
    expect(await getMicrosoftIdToken()).toBeNull();
  });

  it("passes on any other failure", async () => {
    const failure = { errorCode: "popup_window_error" };
    msal.loginPopup.mockRejectedValue(failure);
    const { getMicrosoftIdToken } = await import("./microsoft");
    await expect(getMicrosoftIdToken()).rejects.toBe(failure);
  });
});
