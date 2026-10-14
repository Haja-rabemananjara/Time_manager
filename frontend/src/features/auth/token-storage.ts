import type { LoginTokens } from "./hooks/use-login";
import { decodeToken, type TokenClaims } from "./jwt";

const ACCESS_KEY = "tm.access";
const REFRESH_KEY = "tm.refresh";

// "Rester connecté" keeps the tokens after the browser closes (localStorage);
// otherwise they last for the tab session only (sessionStorage).
export function saveTokens(tokens: LoginTokens, remember: boolean) {
  clearTokens();
  const storage = remember ? localStorage : sessionStorage;
  storage.setItem(ACCESS_KEY, tokens.access);
  storage.setItem(REFRESH_KEY, tokens.refresh);
}

export function getAccessToken(): string | null {
  return sessionStorage.getItem(ACCESS_KEY) ?? localStorage.getItem(ACCESS_KEY);
}

export function getRefreshToken(): string | null {
  return (
    sessionStorage.getItem(REFRESH_KEY) ?? localStorage.getItem(REFRESH_KEY)
  );
}

/** Email and role of the signed-in user, read from the access token. */
export function getCurrentUser(): TokenClaims | null {
  const token = getAccessToken();
  return token ? decodeToken(token) : null;
}

export function clearTokens() {
  for (const storage of [sessionStorage, localStorage]) {
    storage.removeItem(ACCESS_KEY);
    storage.removeItem(REFRESH_KEY);
  }
}

export function getRefreshToken(): string | null {
  return (
    sessionStorage.getItem(REFRESH_KEY) ?? localStorage.getItem(REFRESH_KEY)
  );
}
