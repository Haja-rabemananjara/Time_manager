import {
  BrowserAuthErrorCodes,
  PublicClientApplication,
  type AuthError,
} from "@azure/msal-browser";

const env = () => ({
  clientId: import.meta.env.VITE_AZURE_CLIENT_ID ?? "",
  tenantId: import.meta.env.VITE_AZURE_TENANT_ID ?? "",
});

/** True when the app was built with an Entra ID app registration. */
export function isMicrosoftLoginEnabled(): boolean {
  const { clientId, tenantId } = env();
  return Boolean(clientId && tenantId);
}

let client: Promise<PublicClientApplication> | null = null;

/** One MSAL client per page, kept once it is ready. */
function msal(): Promise<PublicClientApplication> {
  client ??= (async () => {
    const { clientId, tenantId } = env();
    const app = new PublicClientApplication({
      auth: {
        clientId,
        authority: `https://login.microsoftonline.com/${tenantId}`,
        redirectUri: `${window.location.origin}/redirect.html`,
      },
      cache: { cacheLocation: "sessionStorage" },
    });
    await app.initialize();
    return app;
  })().catch((error: unknown) => {
    // Forget the failed client, so the next click tries again.
    client = null;
    throw error;
  });
  return client;
}

/**
 * Gets the MSAL client ready while the login page is open, so the click
 * opens the Microsoft window without waiting for it. A failure here is
 * silent: the click tries again and shows the error.
 */
export function prepareMicrosoftLogin(): void {
  if (!isMicrosoftLoginEnabled()) return;
  msal().catch(() => undefined);
}

/**
 * Opens the Microsoft sign-in window and gives back its id_token,
 * or null when the user closes the window.
 */
export async function getMicrosoftIdToken(): Promise<string | null> {
  const app = await msal();
  try {
    const result = await app.loginPopup({
      scopes: ["openid", "profile", "email"],
      prompt: "select_account",
    });
    return result.idToken;
  } catch (error) {
    if (
      (error as AuthError).errorCode === BrowserAuthErrorCodes.userCancelled
    ) {
      return null;
    }
    throw error;
  }
}
