import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  saveTokens,
} from "@/features/auth/token-storage";

const API_URL = import.meta.env.VITE_API_URL ?? "/api";

let refreshPromise: Promise<string | null> | null = null;

function redirectToLogin(): void {
  clearTokens();
  if (window.location.pathname !== "/connexion") {
    window.location.assign("/connexion");
  }
}

function wasRemembered(): boolean {
  return localStorage.getItem("tm.refresh") !== null;
}

async function refreshAccessToken(): Promise<string | null> {
  const refresh = getRefreshToken();
  if (!refresh) return null;

  const response = await fetch(`${API_URL}/v1/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh }),
  });

  if (!response.ok) return null;

  const tokens = (await response.json()) as { access: string; refresh: string };
  saveTokens(tokens, wasRemembered());
  return tokens.access;
}

export async function apiFetch(
  path: string,
  options: RequestInit = {},
): Promise<Response> {
  const makeRequest = (token: string | null): Promise<Response> => {
    const headers = new Headers(options.headers);
    if (token) headers.set("Authorization", `Bearer ${token}`);
    // A file upload (FormData) needs the browser's own multipart type.
    const isForm = options.body instanceof FormData;
    if (options.body && !isForm && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    return fetch(`${API_URL}${path}`, { ...options, headers });
  };

  let response = await makeRequest(getAccessToken());

  if (response.status === 401) {
    if (!refreshPromise) {
      refreshPromise = refreshAccessToken().finally(() => {
        refreshPromise = null;
      });
    }
    const newAccess = await refreshPromise;

    if (!newAccess) {
      redirectToLogin();
      return response;
    }
    response = await makeRequest(newAccess);
  }

  return response;
}
