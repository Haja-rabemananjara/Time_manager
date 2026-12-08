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

/** One MSAL client per page, created on the first sign-in only. */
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
  })();
  return client;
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
